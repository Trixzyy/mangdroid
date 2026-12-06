import { z } from "zod";
import { snowflake } from "./schemas";

/** The watchdog reads the audit log for the actions a nuke is made of, and contains whoever takes too many of them. */

export const ANTI_NUKE_TIERS = ["relaxed", "balanced", "strict"] as const;

export type AntiNukeTier = (typeof ANTI_NUKE_TIERS)[number];

/** What is counted: members removed, channels or roles deleted, webhooks made, and what trips on the first one. */
export const WATCHED_KINDS = ["removals", "deletes", "webhooks", "instant"] as const;

export type WatchedKind = (typeof WATCHED_KINDS)[number];

export interface TierThresholds {
	removals: number;
	deletes: number;
	webhooks: number;
	/** Whether a bot added, a prune or a dangerous grant is contained on the first one, or only alerted. */
	containInstant: boolean;
	/** Strict also times the offender out, since an accomplice could give their roles back. */
	timeOut: boolean;
}

export const TIER_THRESHOLDS: Readonly<Record<AntiNukeTier, TierThresholds>> = {
	relaxed: { removals: 10, deletes: 5, webhooks: 5, containInstant: false, timeOut: false },
	balanced: { removals: 5, deletes: 3, webhooks: 3, containInstant: true, timeOut: false },
	strict: { removals: 3, deletes: 2, webhooks: 1, containInstant: true, timeOut: true },
};

/** Permissions that let one account wreck a server, by discord.js's own names. */
export const DANGEROUS_PERMISSIONS = [
	"Administrator",
	"BanMembers",
	"KickMembers",
	"ManageGuild",
	"ManageRoles",
	"ManageChannels",
	"ManageWebhooks",
] as const;

export const ANTI_NUKE_LIMITS = {
	windowMinutes: 10,
	maxTrusted: 25,
} as const;

export interface AntiNukeSettings {
	enabled: boolean;
	tier: AntiNukeTier;
	/** Where alerts are posted; the owner is sent each one in a direct message as well. */
	alertChannelId: string | null;
	/** Never contained, though still counted and alerted. */
	trustedUserIds: string[];
	trustedRoleIds: string[];
}

/** On for every server at Balanced, alerting and containing only, because a nuke comes before anyone sets this up. */
export const DEFAULT_ANTI_NUKE: AntiNukeSettings = {
	enabled: true,
	tier: "balanced",
	alertChannelId: null,
	trustedUserIds: [],
	trustedRoleIds: [],
};

export interface AntiNukeOverview extends AntiNukeSettings {
	/** What the bot lacks to watch and contain, by discord.js's own names. */
	botMissing: string[];
}

const trusted = z.array(snowflake).max(ANTI_NUKE_LIMITS.maxTrusted);

export const antiNukePatch = z
	.object({
		enabled: z.boolean().optional(),
		tier: z.enum(ANTI_NUKE_TIERS).optional(),
		alertChannelId: snowflake.nullable().optional(),
		trustedUserIds: trusted.optional(),
		trustedRoleIds: trusted.optional(),
	})
	.strict()
	.refine((patch) => Object.values(patch).some((value) => value !== undefined), "nothing to change");

export type AntiNukePatch = z.infer<typeof antiNukePatch>;

export function isAntiNukeTier(value: unknown): value is AntiNukeTier {
	return typeof value === "string" && (ANTI_NUKE_TIERS as readonly string[]).includes(value);
}
