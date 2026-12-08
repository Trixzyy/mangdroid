import { z } from "zod";
import { snowflake } from "./schemas";

export const CASE_ACTIONS = ["warn", "timeout", "untimeout", "kick", "ban", "softban", "unban", "contain"] as const;

export type CaseAction = (typeof CASE_ACTIONS)[number];

/** What became of the direct message telling a member about an action: `closed` is their settings, never a fault. */
export const DM_OUTCOMES = ["sent", "closed", "notMember", "failed"] as const;

export type DmOutcome = (typeof DM_OUTCOMES)[number];

/** Where an action was taken: through the bot, or in Discord itself and read back from its audit log. */
export const CASE_SOURCES = ["bot", "discord", "anti-nuke"] as const;

export type CaseSource = (typeof CASE_SOURCES)[number];

export const CASE_LIMITS = {
	perPage: 10,
	maxQuery: 100,
} as const;

export interface ModCase {
	/** Null for a warning given before cases were numbered, which is read rather than rewritten. */
	number: number | null;
	action: CaseAction;
	userId: string;
	username: string;
	moderatorId: string;
	moderatorName: string;
	reason: string;
	/** How long a timeout or softban lasts; null for everything else. */
	durationMs: number | null;
	/** Null when no message was tried, as for an unban, or the case was recorded before this was kept. */
	dm: DmOutcome | null;
	/** `bot` for a case recorded before this was kept. */
	source: CaseSource;
	at: string;
}

export interface CasePage {
	items: ModCase[];
	total: number;
	page: number;
	perPage: number;
}

export interface CaseSettings {
	logChannelId: string | null;
	/** False when the bot cannot post in the log channel, so a log that will stay empty says so. */
	canSend: boolean;
	/** Whether bans, unbans, kicks and timeouts made in Discord itself become cases. On unless turned off. */
	outside: boolean;
	/** False without View Audit Log, which is the only way to learn who acted in Discord. */
	canReadAudit: boolean;
}

export const caseQuery = z.object({
	page: z.coerce.number().int().min(1).max(10_000).default(1),
	q: z.string().trim().max(CASE_LIMITS.maxQuery).default(""),
	action: z.enum(CASE_ACTIONS).optional(),
});

/** Either part may be left out, which keeps what is stored. */
export const casePatch = z.object({ logChannelId: snowflake.nullable().optional(), outside: z.boolean().optional() });

export type CasePatch = z.infer<typeof casePatch>;
