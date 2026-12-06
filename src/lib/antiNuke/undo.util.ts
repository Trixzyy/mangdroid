import { ChannelType, type Guild, type GuildChannelCreateOptions, OverwriteType } from "discord.js";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { type IncidentItem } from "@database/models/antiNukeIncident.schema";
import {
	claimUndo,
	findSnapshot,
	setIncidentStatus,
	type StoredIncident,
	type StoredSnapshot,
} from "@database/repositories/antiNukeIncidentRepository";
import { remapGuildIds } from "@database/repositories/guildRepository";
import { auditReason } from "@lib/moderation/moderationActions.util";
import { ANTI_NUKE_LIMITS, type UndoPlan } from "@testify/shared";

const REASON = auditReason("Anti-nuke: undoing an attack");
/** 10026 is "unknown ban" and 10015 "unknown webhook": already put right, which is not a failure. */
const ALREADY_GONE = new Set([10_026, 10_015]);

function unique(items: IncidentItem[], type: IncidentItem["type"]): IncidentItem[] {
	const seen = new Set<string>();
	return items.filter((item) => {
		if (item.type !== type || item.targetId === null || seen.has(item.targetId)) return false;
		seen.add(item.targetId);
		return true;
	});
}

const nameOf = (item: IncidentItem): string => item.name ?? "unnamed";

export function planUndo(incident: Pick<StoredIncident, "items">): UndoPlan {
	return {
		unban: unique(incident.items, "ban").length,
		roles: unique(incident.items, "role").map(nameOf),
		channels: unique(incident.items, "channel").map(nameOf),
		webhooks: unique(incident.items, "webhook").length,
		kicks: unique(incident.items, "kick").length,
		pruned: incident.items.some((item) => item.type === "prune"),
	};
}

/** The plan in words, for the preview on Discord. */
export function planLines(plan: UndoPlan): string[] {
	const lines: string[] = [];
	if (plan.unban > 0) lines.push(`Unban ${String(plan.unban)} member${plan.unban === 1 ? "" : "s"}.`);
	if (plan.roles.length > 0) lines.push(`Make these roles again and give them back: ${plan.roles.join(", ")}.`);
	if (plan.channels.length > 0) lines.push(`Make these channels again: ${plan.channels.join(", ")}.`);
	if (plan.webhooks > 0)
		lines.push(`Delete ${String(plan.webhooks)} webhook${plan.webhooks === 1 ? "" : "s"} they made.`);
	return lines;
}

export function lostLines(plan: UndoPlan): string[] {
	const lines: string[] = [];
	if (plan.channels.length > 0) lines.push("The messages in a deleted channel are gone for good.");
	if (plan.kicks > 0)
		lines.push(`${String(plan.kicks)} removed member${plan.kicks === 1 ? "" : "s"} would need a new invite.`);
	if (plan.pruned) lines.push("Pruned members would need a new invite.");
	if (plan.roles.length + plan.channels.length > 0) {
		lines.push(
			"Things made again get new IDs, so other bots pointing at the old ones need setting again. Mine are moved.",
		);
	}
	return lines;
}

const number = (value: unknown): number => (typeof value === "number" ? value : Number(value ?? 0) || 0);

function bits(value: unknown): bigint {
	try {
		return typeof value === "string" || typeof value === "number" ? BigInt(value) : 0n;
	} catch {
		return 0n;
	}
}

interface RawOverwrite {
	id: string;
	type: number;
	allow: string;
	deny: string;
}

function overwritesOf(value: unknown, moved: Map<string, string>, guild: Guild) {
	if (!Array.isArray(value)) return [];
	return (value as RawOverwrite[])
		.map((overwrite) => ({
			id: moved.get(overwrite.id) ?? overwrite.id,
			type: overwrite.type === 1 ? OverwriteType.Member : OverwriteType.Role,
			allow: bits(overwrite.allow),
			deny: bits(overwrite.deny),
		}))
		.filter((overwrite) => overwrite.type === OverwriteType.Member || guild.roles.cache.has(overwrite.id));
}

async function remakeRoles(
	guild: Guild,
	items: IncidentItem[],
	snapshot: StoredSnapshot | null,
	moved: Map<string, string>,
) {
	const lines: string[] = [];
	// Highest first, so the positions they come back in follow the order they had.
	const ordered = [...items].sort((a, b) => number(b.data?.position) - number(a.data?.position));
	for (const item of ordered) {
		const data = item.data ?? {};
		try {
			const role = await guild.roles.create({
				name: nameOf(item),
				colors: { primaryColor: number(data.color) },
				permissions: bits(data.permissions) & (guild.members.me?.permissions.bitfield ?? 0n),
				hoist: data.hoist === true,
				mentionable: data.mentionable === true,
				reason: REASON,
			});
			moved.set(item.targetId ?? "", role.id);

			const holders = snapshot?.holders.find((entry) => entry.roleId === item.targetId)?.memberIds ?? [];
			const giving = holders.slice(0, ANTI_NUKE_LIMITS.restoreMembersPerRole);
			let given = 0;
			for (const userId of giving) {
				await guild.members
					.addRole({ user: userId, role: role.id, reason: REASON })
					.then(() => (given += 1))
					.catch(() => undefined);
			}
			lines.push(
				holders.length === 0
					? `Made the ${role.name} role again; I had no record of who held it.`
					: `Made the ${role.name} role again and gave it back to ${String(given)} of ${String(holders.length)} members.`,
			);
		} catch {
			lines.push(`Could not make the ${nameOf(item)} role again.`);
		}
	}
	return lines;
}

async function remakeChannels(
	guild: Guild,
	items: IncidentItem[],
	snapshot: StoredSnapshot | null,
	moved: Map<string, string>,
) {
	const lines: string[] = [];
	const placed = (item: IncidentItem) => snapshot?.channels.find((entry) => entry.channelId === item.targetId);
	const ordered = [...items].sort((a, b) => {
		const category =
			Number(b.data?.type === ChannelType.GuildCategory) - Number(a.data?.type === ChannelType.GuildCategory);
		return category !== 0 ? category : (placed(a)?.position ?? 0) - (placed(b)?.position ?? 0);
	});

	for (const item of ordered) {
		const data = item.data ?? {};
		const parentWas = placed(item)?.parentId ?? (typeof data.parent_id === "string" ? data.parent_id : null);
		const parent =
			parentWas === null
				? undefined
				: (moved.get(parentWas) ?? (guild.channels.cache.has(parentWas) ? parentWas : undefined));
		try {
			const created = await guild.channels.create({
				name: nameOf(item),
				type: number(data.type),
				...(typeof data.topic === "string" ? { topic: data.topic } : {}),
				nsfw: data.nsfw === true,
				...(data.rate_limit_per_user === undefined ? {} : { rateLimitPerUser: number(data.rate_limit_per_user) }),
				...(parent === undefined ? {} : { parent }),
				...(placed(item) === undefined ? {} : { position: placed(item)?.position }),
				permissionOverwrites: overwritesOf(data.permission_overwrites, moved, guild),
				reason: REASON,
			} as GuildChannelCreateOptions);
			moved.set(item.targetId ?? "", created.id);
			lines.push(`Made #${created.name} again.`);
		} catch {
			lines.push(`Could not make #${nameOf(item)} again.`);
		}
	}
	return lines;
}

async function counted(targets: IncidentItem[], undo: (id: string) => Promise<unknown>): Promise<[number, number]> {
	let done = 0;
	let failed = 0;
	// One at a time, so a big undo stays inside Discord's limits rather than earning the bot a block.
	for (const item of targets) {
		try {
			await undo(item.targetId ?? "");
			done += 1;
		} catch (error) {
			const code = (error as { code?: unknown }).code;
			if (typeof code === "number" && ALREADY_GONE.has(code)) continue;
			failed += 1;
		}
	}
	return [done, failed];
}

/** Puts back what it can, in an order where each step can use the last: roles, then channels, then bans and webhooks. */
export async function runUndo(
	client: TestifyClient,
	guild: Guild,
	incident: Pick<StoredIncident, "items">,
	snapshot: StoredSnapshot | null,
): Promise<string[]> {
	const moved = new Map<string, string>();
	const lines = [
		...(await remakeRoles(guild, unique(incident.items, "role"), snapshot, moved)),
		...(await remakeChannels(guild, unique(incident.items, "channel"), snapshot, moved)),
	];

	const [unbanned, unbanFailed] = await counted(unique(incident.items, "ban"), (id) => guild.bans.remove(id, REASON));
	if (unbanned + unbanFailed > 0) {
		lines.push(
			`Unbanned ${String(unbanned)} member${unbanned === 1 ? "" : "s"}${unbanFailed > 0 ? `; ${String(unbanFailed)} could not be` : ""}.`,
		);
	}
	const [deleted] = await counted(unique(incident.items, "webhook"), (id) =>
		client.deleteWebhook(id, { reason: REASON }),
	);
	if (deleted > 0) lines.push(`Deleted ${String(deleted)} webhook${deleted === 1 ? "" : "s"} they made.`);

	if (moved.size > 0) {
		const changed = await remapGuildIds(guild.id, moved);
		if (changed > 0) lines.push(`Pointed ${String(changed)} of my settings at the channels and roles made again.`);
	}
	lines.push(...lostLines(planUndo(incident)).filter((line) => !line.startsWith("Things made again")));
	return lines.length === 0 ? ["There was nothing to put back."] : lines;
}

export type UndoOutcome = { kind: "done"; lines: string[] } | { kind: "refused" };

/** Claims the incident so nobody runs it twice, puts everything back, and records what happened. */
export async function undoIncident(
	client: TestifyClient,
	guild: Guild,
	incidentId: string,
	by: { id: string; name: string },
): Promise<UndoOutcome> {
	const claimed = await claimUndo(guild.id, incidentId, by);
	if (claimed === null) return { kind: "refused" };

	try {
		const lines = await runUndo(client, guild, claimed, await findSnapshot(guild.id));
		await setIncidentStatus(incidentId, "undone", lines);
		return { kind: "done", lines };
	} catch (error) {
		client.logger.warn({ err: toError(error), guildId: guild.id }, "[ANTI_NUKE] An undo stopped partway.");
		const lines = ["Undo stopped partway. Press Undo again to try the rest."];
		await setIncidentStatus(incidentId, "interrupted", lines);
		return { kind: "done", lines };
	}
}
