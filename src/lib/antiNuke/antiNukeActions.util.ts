import { ButtonStyle, type Guild, type GuildAuditLogsEntry, type MessageCreateOptions } from "discord.js";
import { HOUR_MS, MINUTE_MS, SECOND_MS } from "@config/constants";
import { customId } from "@core/button";
import { type TestifyClient } from "@core/client";
import { icon } from "@core/emoji";
import { toError } from "@core/errors";
import { type IncidentItem } from "@database/models/antiNukeIncident.schema";
import {
	addIncidentItems,
	createIncident,
	interruptCutShort,
	pauseSnapshot,
	setIncidentStatus,
	type StoredIncident,
} from "@database/repositories/antiNukeIncidentRepository";
import { ANTI_UNDO_ID } from "@lib/antiNuke/antiNuke.constants";
import { readAntiNuke } from "@lib/antiNuke/antiNukeSettings.util";
import { contain, type Containment } from "@lib/antiNuke/contain.util";
import { undoIncident } from "@lib/antiNuke/undo.util";
import { classify, type Observed, Recent, watch, type Watch } from "@lib/antiNuke/watchdog.util";
import { button, row } from "@lib/discord/components.util";
import { embed } from "@lib/discord/embeds.util";
import { clip, escapeMarkdown } from "@lib/format/format.util";
import { type CaseInput } from "@lib/moderation/caseActions.util";
import { ANTI_NUKE_LIMITS, type AntiNukeSettings, type IncidentItemType } from "@testify/shared";

const WINDOW_MS = ANTI_NUKE_LIMITS.windowMinutes * MINUTE_MS;

const recent = new Recent();
/** The incident a person's attack is being written into, while their window lasts. */
const open = new Map<string, { id: string; until: number }>();

export function clearAntiNukeWatch(): void {
	watch.clear();
	recent.clear();
	open.clear();
}

/** The button that opens the undo preview; it carries the server so a press in a direct message still finds it. */
export function undoButtonRow(guildId: string, incidentId: string) {
	return row(
		button({ id: customId(ANTI_UNDO_ID, "plan", guildId, incidentId), label: "Undo…", style: ButtonStyle.Danger }),
	);
}

/** Who did it, as far as what the watchdog may do about them goes. */
export type Standing = "owner" | "trusted" | "anyone";

async function standingOf(guild: Guild, userId: string, settings: AntiNukeSettings): Promise<Standing> {
	if (guild.ownerId === userId) return "owner";
	if (settings.trustedUserIds.includes(userId)) return "trusted";
	if (settings.trustedRoleIds.length === 0) return "anyone";
	const member = await guild.members.fetch(userId).catch(() => null);
	return member?.roles.cache.some((role) => settings.trustedRoleIds.includes(role.id)) === true ? "trusted" : "anyone";
}

const LEFT_ALONE: Record<Exclude<Standing, "anyone">, string> = {
	owner: "They own the server, so I only tell you.",
	trusted: "They are on the watchdog's trusted list, so I only tell you.",
};

/** How the alert heads each kind of target; a prune names nobody, so it has no row. */
const TOUCHED: Record<Exclude<IncidentItemType, "prune">, string> = {
	ban: "Banned",
	kick: "Removed",
	channel: "Deleted channels",
	role: "Deleted roles",
	webhook: "Webhooks made",
	bot: "Bot added",
	grant: "Role changed",
};
const NAMES_SHOWN = 5;
const NAME_LENGTH = 32;

type Touched = Pick<IncidentItem, "type" | "targetId" | "name">;

/** Names rather than mentions, because a role or channel mention does not resolve in the owner's direct messages. */
function touchedLines(items: readonly Touched[]): string[] {
	return (Object.keys(TOUCHED) as (keyof typeof TOUCHED)[]).flatMap((type) => {
		const names = new Map<string, string>();
		for (const item of items) {
			if (item.type !== type || item.targetId === null) continue;
			names.set(item.targetId, item.name ?? item.targetId);
		}
		if (names.size === 0) return [];
		const shown = [...names.values()].slice(0, NAMES_SHOWN).map((name) => escapeMarkdown(clip(name, NAME_LENGTH)));
		const more = names.size > shown.length ? ` and ${String(names.size - shown.length)} more` : "";
		return [`**${TOUCHED[type]}:** ${shown.join(", ")}${more}`];
	});
}

/** The alert, to the chosen channel and the owner alike; it names people and pings nobody. */
export function antiNukeAlert(
	seen: Observed,
	name: string,
	count: number,
	standing: Standing,
	result: Containment | null,
	incidentId: string | null = null,
	guildId = "",
	byAlarm = false,
	items: readonly Touched[] = [],
): MessageCreateOptions {
	const times = count === 1 ? "once" : `${String(count)} times`;
	const what = byAlarm
		? `**${escapeMarkdown(name)}** ${seen.detail} while the server-wide alarm was up, which contains anybody's first action.`
		: seen.kind === "instant"
			? `**${escapeMarkdown(name)}** ${seen.detail}.`
			: `**${escapeMarkdown(name)}** ${seen.detail} ${times} in ${String(ANTI_NUKE_LIMITS.windowMinutes)} minutes.`;

	const touched = touchedLines(items);
	const lines =
		standing !== "anyone"
			? [LEFT_ALONE[standing]]
			: result === null
				? ["On this server's strictness I only tell you about this, without acting."]
				: [
						...result.done.map((line) => `${icon("check")} ${escapeMarkdown(line)}`),
						...result.problems.map((line) => `${icon("warning")} ${escapeMarkdown(line)}`),
						...(result.done.length === 0 && result.problems.length === 0 ? ["Nothing needed taking away."] : []),
					];

	return {
		embeds: [
			embed({
				category: "moderation",
				icon: "shield",
				title: "Anti-nuke",
				description: `${what}\n<@${seen.executorId}> (\`${seen.executorId}\`)\n\n${lines.join("\n")}`,
				fields: [
					...(touched.length === 0 ? [] : [{ name: "What was hit", value: touched.join("\n") }]),
					{
						name: "If this was expected",
						value:
							"Give their roles back in **Server Settings → Members**, and add them to the trusted list with `/staff` → Anti-nuke.",
					},
					...(incidentId === null
						? []
						: [{ name: "Put it back", value: "**Undo…** shows what can be put back before anything is done." }]),
				],
			}),
		],
		components: incidentId === null ? [] : [undoButtonRow(guildId, incidentId)],
		allowedMentions: { parse: [] },
	};
}

/** Posts to the alert channel and messages the owner, whose copy names the server because they may own several. */
export async function tell(
	client: TestifyClient,
	guild: Guild,
	settings: AntiNukeSettings,
	message: MessageCreateOptions,
) {
	const warn = (error: unknown) => {
		client.logger.warn({ err: toError(error), guildId: guild.id }, "[ANTI_NUKE] Could not deliver an alert");
	};

	if (settings.alertChannelId !== null) {
		const channel = await guild.channels.fetch(settings.alertChannelId).catch(() => null);
		if (channel?.isSendable() === true) await channel.send(message).catch(warn);
	}
	const owner = await guild.fetchOwner().catch(() => null);
	if (owner !== null && !owner.user.bot) {
		await owner.send({ ...message, content: `Anti-nuke in **${escapeMarkdown(guild.name)}**` }).catch(warn);
	}
}

/** The alert for the server-wide alarm, with the way to stand it down. */
export function alarmAlert(guildId: string, until: number): MessageCreateOptions {
	return {
		embeds: [
			embed({
				category: "moderation",
				icon: "alarm",
				title: "Anti-nuke: server-wide alarm",
				description:
					`Watched actions from everybody together passed this server's limit in ${String(ANTI_NUKE_LIMITS.windowMinutes)} minutes, which is how an attack spread over several accounts looks.\n\n` +
					`Until <t:${String(Math.floor(until / SECOND_MS))}:t>, anybody who bans, removes, deletes a channel or role, or makes a webhook is contained on the first one. The owner and the trusted list are only reported.`,
			}),
		],
		components: [
			row(button({ id: customId(ANTI_UNDO_ID, "calm", guildId), label: "Stand down", style: ButtonStyle.Secondary })),
		],
		allowedMentions: { parse: [] },
	};
}

/** Ends the alarm early, and tells the server who did; answers whether one was raised. */
export async function standDown(client: TestifyClient, guild: Guild, by: string): Promise<boolean> {
	if (!watch.endAlarm(guild.id)) return false;
	client.logger.info({ guildId: guild.id }, "[ANTI_NUKE] The alarm was stood down.");
	await tell(client, guild, await readAntiNuke(guild.id), {
		embeds: [
			embed({
				category: "moderation",
				icon: "shield",
				title: "Anti-nuke: alarm stood down",
				description: `${by} stood the server-wide alarm down. Each person is counted on their own again.`,
			}),
		],
		allowedMentions: { parse: [] },
	});
	return true;
}

/** Writes the attack down, so it can be undone and so a restart mid-response is noticed; a failed write costs only that. */
async function openIncident(
	client: TestifyClient,
	guild: Guild,
	key: string,
	seen: Observed,
	name: string,
	items: IncidentItem[],
	containing: boolean,
	now: number,
): Promise<string | null> {
	try {
		const incident = await createIncident(guild.id, {
			executorId: seen.executorId,
			executorName: name,
			detail: seen.detail,
			status: containing ? "containing" : "reported",
			items,
		});
		open.set(key, { id: incident.id, until: now + WINDOW_MS });
		await pauseSnapshot(guild.id, new Date(now + ANTI_NUKE_LIMITS.snapshotPauseHours * HOUR_MS));
		return incident.id;
	} catch (error) {
		client.logger.warn({ err: toError(error), guildId: guild.id }, "[ANTI_NUKE] Could not record an incident");
		return null;
	}
}

function scheduleAutoUndo(client: TestifyClient, guild: Guild, settings: AntiNukeSettings, incidentId: string): void {
	const timer = setTimeout(() => {
		void (async () => {
			try {
				const outcome = await undoIncident(client, guild, incidentId, {
					id: client.user?.id ?? "",
					name: "Automatic undo",
				});
				if (outcome.kind === "refused") return;
				await tell(client, guild, settings, undoneMessage(outcome.lines, "automatically"));
			} catch (error) {
				client.logger.warn({ err: toError(error), guildId: guild.id }, "[ANTI_NUKE] Automatic undo failed");
			}
		})();
	}, ANTI_NUKE_LIMITS.autoUndoDelaySeconds * SECOND_MS);
	timer.unref();
}

/** What an undo did, posted where the alert went. */
export function undoneMessage(lines: string[], by: string): MessageCreateOptions {
	return {
		embeds: [
			embed({
				category: "moderation",
				icon: "shield",
				title: "Anti-nuke: undone",
				description: `Undone ${by}.\n\n${lines.map((line) => `• ${escapeMarkdown(line)}`).join("\n")}`,
			}),
		],
		allowedMentions: { parse: [] },
	};
}

/** One watched action: count it, and at the line contain whoever did it, write it down and tell the server. */
export async function respond(
	client: TestifyClient,
	guild: Guild,
	seen: Observed,
	now: number = Date.now(),
	watcher: Watch = watch,
): Promise<void> {
	if (seen.executorId === client.user?.id) return;

	try {
		const settings = await readAntiNuke(guild.id);
		if (!settings.enabled) return;

		const key = `${guild.id}:${seen.executorId}`;
		const item = { ...seen.item, at: new Date(now) };
		const running = open.get(key);
		const current = running !== undefined && now < running.until ? running.id : null;
		if (current === null) recent.add(key, item, now);
		else await addIncidentItems(current, [item]);

		const standing = await standingOf(guild, seen.executorId, settings);
		const verdict = watcher.judge(guild.id, seen, settings, now, standing === "anyone");
		if (verdict.raised) {
			client.logger.warn({ guildId: guild.id }, "[ANTI_NUKE] The server-wide alarm was raised.");
			const until = watcher.alarmUntil(guild.id, now) ?? now;
			await pauseSnapshot(guild.id, new Date(now + ANTI_NUKE_LIMITS.snapshotPauseHours * HOUR_MS)).catch(
				() => undefined,
			);
			await tell(client, guild, settings, alarmAlert(guild.id, until));
		}
		if (verdict.kind !== "trip") return;

		const containing = verdict.contain && standing === "anyone";
		const name = (await client.users.fetch(seen.executorId).catch(() => null))?.username ?? seen.executorId;
		const items = current === null ? recent.take(key) : [item];
		const incidentId = current ?? (await openIncident(client, guild, key, seen, name, items, containing, now));

		const why = verdict.byAlarm ? `${seen.detail} during the server-wide alarm` : `${seen.detail} too fast`;
		const result = containing ? await contain(guild, seen, settings, why) : null;
		if (incidentId !== null && containing) await setIncidentStatus(incidentId, "contained").catch(() => undefined);

		client.logger.warn(
			{ guildId: guild.id, userId: seen.executorId, kind: seen.kind, standing },
			"[ANTI_NUKE] The watchdog tripped.",
		);
		await tell(
			client,
			guild,
			settings,
			antiNukeAlert(seen, name, verdict.count, standing, result, incidentId, guild.id, verdict.byAlarm, items),
		);
		if (incidentId !== null && current === null && containing && settings.autoUndo) {
			scheduleAutoUndo(client, guild, settings, incidentId);
		}
	} catch (error) {
		client.logger.warn({ err: toError(error), guildId: guild.id }, "[ANTI_NUKE] Could not judge an action");
	}
}

export async function watchAuditEntry(
	client: TestifyClient,
	guild: Guild,
	entry: Pick<GuildAuditLogsEntry, "action" | "executorId" | "targetId" | "changes">,
): Promise<void> {
	const seen = classify(entry);
	if (seen !== null) await respond(client, guild, seen);
}

const CASE_KINDS: Partial<Record<CaseInput["action"], string>> = {
	ban: "banned a member",
	softban: "banned a member",
	kick: "removed a member",
};

/** A removal made through the bot shows in the audit log as the bot's, so the case says who really asked for it. */
export function observeCase(client: TestifyClient, guild: Guild, input: CaseInput): void {
	const detail = CASE_KINDS[input.action];
	if (detail === undefined || (input.source ?? "bot") !== "bot") return;
	if (input.moderator.id === client.user?.id) return;
	const type = input.action === "kick" ? "kick" : "ban";
	void respond(client, guild, {
		executorId: input.moderator.id,
		kind: "removals",
		detail,
		item: { type, targetId: input.user.id, name: input.user.username, data: null },
	});
}

/** The alert for a response a restart cut short, with the same way to undo it. */
export function cutShortMessage(
	incident: Pick<StoredIncident, "id" | "guildId" | "executorId" | "executorName" | "detail">,
) {
	return {
		embeds: [
			embed({
				category: "moderation",
				icon: "shield",
				title: "Anti-nuke: cut short",
				description:
					`I restarted while dealing with **${escapeMarkdown(incident.executorName)}** (\`${incident.executorId}\`), who ${incident.detail}. ` +
					"What I was doing may not have finished, so check their roles and the server.",
			}),
		],
		components: [undoButtonRow(incident.guildId, incident.id)],
		allowedMentions: { parse: [] },
	} satisfies MessageCreateOptions;
}

export async function reportCutShort(client: TestifyClient): Promise<void> {
	try {
		for (const incident of await interruptCutShort()) {
			const guild = client.guilds.cache.get(incident.guildId);
			if (guild === undefined) continue;
			await tell(client, guild, await readAntiNuke(guild.id), cutShortMessage(incident));
		}
	} catch (error) {
		client.logger.warn({ err: toError(error) }, "[ANTI_NUKE] Could not check for responses a restart cut short");
	}
}
