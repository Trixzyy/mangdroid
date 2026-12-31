import { AuditLogEvent, type GuildAuditLogsEntry, PermissionsBitField } from "discord.js";
import { MINUTE_MS } from "@config/constants";
import { type IncidentItem } from "@database/models/antiNukeIncident.schema";
import {
	ALARM_POINTS,
	ANTI_NUKE_LIMITS,
	type AntiNukeSettings,
	DANGEROUS_PERMISSIONS,
	TIER_THRESHOLDS,
	type IncidentItemType,
	type WatchedKind,
} from "@testify/shared";

const WINDOW_MS = ANTI_NUKE_LIMITS.windowMinutes * MINUTE_MS;
const ALARM_MS = ANTI_NUKE_LIMITS.alarmMinutes * MINUTE_MS;
const SWEEP_AT = 5_000;

/** One watched action, read from an audit log entry or from a case the bot recorded for somebody. */
export interface Observed {
	executorId: string;
	kind: WatchedKind;
	/** What they did, as the alert says it: "banned a member". */
	detail: string;
	/** A role just given a dangerous permission, and which ones, so containment can take them back off it. */
	grant?: { roleId: string; permissions: string[] };
	/** What undo needs to put it back. */
	item: Omit<IncidentItem, "at">;
}

type Entry = Pick<GuildAuditLogsEntry, "action" | "executorId" | "targetId" | "changes"> & { target?: unknown };

const COUNTED: Partial<Record<AuditLogEvent, Pick<Observed, "kind" | "detail"> & { type: IncidentItemType }>> = {
	[AuditLogEvent.MemberBanAdd]: { kind: "removals", detail: "banned a member", type: "ban" },
	[AuditLogEvent.MemberKick]: { kind: "removals", detail: "removed a member", type: "kick" },
	[AuditLogEvent.MemberPrune]: { kind: "instant", detail: "pruned members", type: "prune" },
	[AuditLogEvent.ChannelDelete]: { kind: "deletes", detail: "deleted a channel", type: "channel" },
	[AuditLogEvent.RoleDelete]: { kind: "deletes", detail: "deleted a role", type: "role" },
	[AuditLogEvent.WebhookCreate]: { kind: "webhooks", detail: "made a webhook", type: "webhook" },
	[AuditLogEvent.BotAdd]: { kind: "instant", detail: "added a bot", type: "bot" },
};

/** The values a deleted thing had, which Discord puts in the delete entry's changes as their old side. */
function oldValues(entry: Entry): Record<string, unknown> {
	return Object.fromEntries(entry.changes.map((change) => [change.key, change.old ?? change.new]));
}

function targetName(entry: Entry, values: Record<string, unknown>): string | null {
	if (typeof values.name === "string") return values.name;
	const target = entry.target as { username?: unknown; name?: unknown } | null | undefined;
	if (typeof target?.username === "string") return target.username;
	return typeof target?.name === "string" ? target.name : null;
}

function itemOf(entry: Entry, type: IncidentItemType): Omit<IncidentItem, "at"> {
	const values = oldValues(entry);
	const keepsData = type === "channel" || type === "role";
	return { type, targetId: entry.targetId, name: targetName(entry, values), data: keepsData ? values : null };
}

function bits(value: unknown): bigint {
	try {
		return typeof value === "string" || typeof value === "number" ? BigInt(value) : 0n;
	} catch {
		return 0n;
	}
}

/** The dangerous permissions a role update or a new role gave that it did not have before. */
export function grantedDanger(entry: Entry): string[] {
	const change = entry.changes.find((each) => (each.key as string) === "permissions");
	if (change === undefined) return [];

	const gained = bits(change.new) & ~bits(change.old);
	return new PermissionsBitField(gained)
		.toArray()
		.filter((name) => (DANGEROUS_PERMISSIONS as readonly string[]).includes(name));
}

/** What an audit log entry counts as, or null for one the watchdog does not watch. */
export function classify(entry: Entry): Observed | null {
	if (entry.executorId === null) return null;

	if (entry.action === AuditLogEvent.RoleUpdate || entry.action === AuditLogEvent.RoleCreate) {
		const permissions = grantedDanger(entry);
		if (permissions.length === 0 || entry.targetId === null) return null;
		return {
			executorId: entry.executorId,
			kind: "instant",
			detail: `gave a role ${permissions.join(", ")}`,
			grant: { roleId: entry.targetId, permissions },
			item: {
				type: "grant",
				targetId: entry.targetId,
				name: targetName(entry, oldValues(entry)),
				data: { permissions },
			},
		};
	}

	const counted = COUNTED[entry.action];
	if (counted === undefined) return null;
	return {
		executorId: entry.executorId,
		kind: counted.kind,
		detail: counted.detail,
		item: itemOf(entry, counted.type),
	};
}

/** `raised` is true only on the action that raised the server-wide alarm. */
export type Verdict =
	| { kind: "counted"; count: number; raised: boolean }
	| { kind: "trip"; count: number; contain: boolean; raised: boolean; byAlarm: boolean };

/** Per person and kind, over the window, and per person for whether they were contained already. */
export class Watch {
	readonly #hits = new Map<string, number[]>();
	readonly #tripped = new Map<string, number>();
	/** Each server's score from everybody together, as points with when they were added. */
	readonly #scores = new Map<string, { at: number; points: number; by: string }[]>();
	readonly #alarms = new Map<string, number>();

	/** `scores` is false for the owner and the trusted list, whose actions never add to the server-wide alarm. */
	judge(guildId: string, seen: Observed, settings: AntiNukeSettings, now: number, scores = true): Verdict {
		if (this.#hits.size > SWEEP_AT) this.#sweep(now);
		const key = `${guildId}:${seen.executorId}:${seen.kind}`;
		const recent = [...(this.#hits.get(key) ?? []).filter((at) => now - at < WINDOW_MS), now];
		this.#hits.set(key, recent);

		const tier = TIER_THRESHOLDS[settings.tier];
		const raised = scores && this.#score(guildId, seen, tier.alarmPoints, now);
		const alarm = raised || this.alarmUntil(guildId, now) !== null;
		const own = seen.kind === "instant" ? 1 : tier[seen.kind];
		const threshold = alarm ? 1 : own;
		if (recent.length < threshold) return { kind: "counted", count: recent.length, raised };

		// One response per person per window; whatever they do after is already in hand.
		const person = `${guildId}:${seen.executorId}`;
		const last = this.#tripped.get(person);
		if (last !== undefined && now - last < WINDOW_MS && seen.grant === undefined) {
			return { kind: "counted", count: recent.length, raised };
		}
		this.#tripped.set(person, now);

		return {
			kind: "trip",
			count: recent.length,
			contain: alarm || seen.kind !== "instant" || tier.containInstant,
			raised,
			byAlarm: recent.length < own,
		};
	}

	/** Adds the action to the server's score, and answers whether this one raised the alarm. */
	#score(guildId: string, seen: Observed, limit: number | null, now: number): boolean {
		const scored = [...(this.#scores.get(guildId) ?? []).filter((each) => now - each.at < WINDOW_MS)];
		scored.push({ at: now, points: ALARM_POINTS[seen.kind], by: seen.executorId });
		this.#scores.set(guildId, scored);
		if (limit === null || this.alarmUntil(guildId, now) !== null) return false;

		const total = scored.reduce((sum, each) => sum + each.points, 0);
		const people = new Set(scored.map((each) => each.by)).size;
		if (total < limit || people < ANTI_NUKE_LIMITS.alarmPeople) return false;
		this.#alarms.set(guildId, now + ALARM_MS);
		return true;
	}

	alarmUntil(guildId: string, now: number): number | null {
		const until = this.#alarms.get(guildId);
		return until !== undefined && now < until ? until : null;
	}

	/** An admin standing it down starts the score again, so the same burst does not raise it straight back. */
	endAlarm(guildId: string): boolean {
		this.#scores.delete(guildId);
		return this.#alarms.delete(guildId);
	}

	#sweep(now: number): void {
		for (const [key, hits] of this.#hits) if (hits.every((at) => now - at >= WINDOW_MS)) this.#hits.delete(key);
		for (const [key, at] of this.#tripped) if (now - at >= WINDOW_MS) this.#tripped.delete(key);
		for (const [key, scored] of this.#scores)
			if (scored.every((each) => now - each.at >= WINDOW_MS)) this.#scores.delete(key);
		for (const [key, until] of this.#alarms) if (now >= until) this.#alarms.delete(key);
	}

	clear(): void {
		this.#hits.clear();
		this.#tripped.clear();
		this.#scores.clear();
		this.#alarms.clear();
	}
}

/** The one the bot runs on; the alarm it holds is read by the panel and the dashboard. */
export const watch = new Watch();

/** What each person did over the window, held until a trip turns it into an incident. */
export class Recent {
	readonly #items = new Map<string, IncidentItem[]>();

	add(key: string, item: IncidentItem, now: number): void {
		if (this.#items.size > SWEEP_AT) {
			for (const [each, items] of this.#items) {
				if (items.every((held) => now - held.at.getTime() >= WINDOW_MS)) this.#items.delete(each);
			}
		}
		const kept = (this.#items.get(key) ?? []).filter((held) => now - held.at.getTime() < WINDOW_MS);
		kept.push(item);
		this.#items.set(key, kept.slice(-ANTI_NUKE_LIMITS.itemsPerIncident));
	}

	take(key: string): IncidentItem[] {
		const items = this.#items.get(key) ?? [];
		this.#items.delete(key);
		return items;
	}

	clear(): void {
		this.#items.clear();
	}
}
