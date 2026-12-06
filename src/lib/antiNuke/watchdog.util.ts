import { AuditLogEvent, type GuildAuditLogsEntry, PermissionsBitField } from "discord.js";
import { MINUTE_MS } from "@config/constants";
import {
	ANTI_NUKE_LIMITS,
	type AntiNukeSettings,
	DANGEROUS_PERMISSIONS,
	TIER_THRESHOLDS,
	type WatchedKind,
} from "@testify/shared";

const WINDOW_MS = ANTI_NUKE_LIMITS.windowMinutes * MINUTE_MS;
const SWEEP_AT = 5_000;

/** One watched action, read from an audit log entry or from a case the bot recorded for somebody. */
export interface Observed {
	executorId: string;
	kind: WatchedKind;
	/** What they did, as the alert says it: "banned a member". */
	detail: string;
	/** A role just given a dangerous permission, and which ones, so containment can take them back off it. */
	grant?: { roleId: string; permissions: string[] };
}

type Entry = Pick<GuildAuditLogsEntry, "action" | "executorId" | "targetId" | "changes">;

const COUNTED: Partial<Record<AuditLogEvent, Pick<Observed, "kind" | "detail">>> = {
	[AuditLogEvent.MemberBanAdd]: { kind: "removals", detail: "banned a member" },
	[AuditLogEvent.MemberKick]: { kind: "removals", detail: "removed a member" },
	[AuditLogEvent.MemberPrune]: { kind: "instant", detail: "pruned members" },
	[AuditLogEvent.ChannelDelete]: { kind: "deletes", detail: "deleted a channel" },
	[AuditLogEvent.RoleDelete]: { kind: "deletes", detail: "deleted a role" },
	[AuditLogEvent.WebhookCreate]: { kind: "webhooks", detail: "made a webhook" },
	[AuditLogEvent.BotAdd]: { kind: "instant", detail: "added a bot" },
};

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
		};
	}

	const counted = COUNTED[entry.action];
	return counted === undefined ? null : { executorId: entry.executorId, ...counted };
}

export type Verdict = { kind: "counted"; count: number } | { kind: "trip"; count: number; contain: boolean };

/** Per person and kind, over the window, and per person for whether they were contained already. */
export class Watch {
	readonly #hits = new Map<string, number[]>();
	readonly #tripped = new Map<string, number>();

	judge(guildId: string, seen: Observed, settings: AntiNukeSettings, now: number): Verdict {
		if (this.#hits.size > SWEEP_AT) this.#sweep(now);
		const key = `${guildId}:${seen.executorId}:${seen.kind}`;
		const recent = [...(this.#hits.get(key) ?? []).filter((at) => now - at < WINDOW_MS), now];
		this.#hits.set(key, recent);

		const tier = TIER_THRESHOLDS[settings.tier];
		const threshold = seen.kind === "instant" ? 1 : tier[seen.kind];
		if (recent.length < threshold) return { kind: "counted", count: recent.length };

		// One response per person per window; whatever they do after is already in hand.
		const person = `${guildId}:${seen.executorId}`;
		const last = this.#tripped.get(person);
		if (last !== undefined && now - last < WINDOW_MS && seen.grant === undefined) {
			return { kind: "counted", count: recent.length };
		}
		this.#tripped.set(person, now);

		return { kind: "trip", count: recent.length, contain: seen.kind !== "instant" || tier.containInstant };
	}

	#sweep(now: number): void {
		for (const [key, hits] of this.#hits) if (hits.every((at) => now - at >= WINDOW_MS)) this.#hits.delete(key);
		for (const [key, at] of this.#tripped) if (now - at >= WINDOW_MS) this.#tripped.delete(key);
	}

	clear(): void {
		this.#hits.clear();
		this.#tripped.clear();
	}
}
