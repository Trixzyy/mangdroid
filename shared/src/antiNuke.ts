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
	/** The server-wide score, from everybody together, that raises the alarm; null leaves it off. */
	alarmPoints: number | null;
}

export const TIER_THRESHOLDS: Readonly<Record<AntiNukeTier, TierThresholds>> = {
	relaxed: { removals: 10, deletes: 5, webhooks: 5, containInstant: false, timeOut: false, alarmPoints: null },
	balanced: { removals: 5, deletes: 3, webhooks: 3, containInstant: true, timeOut: false, alarmPoints: 10 },
	strict: { removals: 3, deletes: 2, webhooks: 1, containInstant: true, timeOut: true, alarmPoints: 6 },
};

/** What each watched action adds to the server-wide score, so five accounts deleting a channel each still add up. */
export const ALARM_POINTS: Readonly<Record<WatchedKind, number>> = {
	removals: 1,
	deletes: 2,
	webhooks: 2,
	instant: 4,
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
	/** What one incident remembers; an attack past this is still contained, but undone only this far. */
	itemsPerIncident: 500,
	incidentDays: 30,
	/** How many different people the server-wide score needs before it raises the alarm, since one person has a limit of their own. */
	alarmPeople: 2,
	incidentsShown: 10,
	/** The snapshot stops refreshing this long after an attack, so a damaged server never overwrites a good one. */
	snapshotPauseHours: 2,
	snapshotMembersPerRole: 5_000,
	/** How many people undo gives a recreated role back to, since each is its own request to Discord. */
	restoreMembersPerRole: 500,
	/** Automatic undo waits this long, so the attacker's last requests have landed before it starts. */
	autoUndoDelaySeconds: 30,
	/** Once raised, the alarm contains anybody's first watched action for this long. */
	alarmMinutes: 60,
} as const;

export interface AntiNukeSettings {
	enabled: boolean;
	tier: AntiNukeTier;
	/** Where alerts are posted; the owner is sent each one in a direct message as well. */
	alertChannelId: string | null;
	/** Never contained, though still counted and alerted. */
	trustedUserIds: string[];
	trustedRoleIds: string[];
	/** Undo straight after containing, instead of waiting for an admin's press. */
	autoUndo: boolean;
}

/** On for every server at Balanced, alerting and containing only, because a nuke comes before anyone sets this up. */
export const DEFAULT_ANTI_NUKE: AntiNukeSettings = {
	enabled: true,
	tier: "balanced",
	alertChannelId: null,
	trustedUserIds: [],
	trustedRoleIds: [],
	autoUndo: false,
};

/** What an attack did that undo looks at: a ban comes back, a deleted channel or role is made again, a webhook goes. */
export const INCIDENT_ITEM_TYPES = ["ban", "kick", "channel", "role", "webhook", "prune", "bot", "grant"] as const;

export type IncidentItemType = (typeof INCIDENT_ITEM_TYPES)[number];

export const INCIDENT_STATUSES = ["containing", "contained", "reported", "undoing", "undone", "interrupted"] as const;

export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

/** One attack as the dashboard shows it. */
export interface AntiNukeIncident {
	id: string;
	executorId: string;
	executorName: string;
	detail: string;
	status: IncidentStatus;
	at: string;
	counts: Partial<Record<IncidentItemType, number>>;
	undoneByName: string | null;
	result: string[];
}

/** What undo would do, shown before it does it. */
export interface UndoPlan {
	unban: number;
	roles: string[];
	channels: string[];
	webhooks: number;
	/** What cannot come back: removed members, a prune, and the messages in each deleted channel. */
	kicks: number;
	pruned: boolean;
}

export function planIsEmpty(plan: UndoPlan): boolean {
	return plan.unban === 0 && plan.roles.length === 0 && plan.channels.length === 0 && plan.webhooks === 0;
}

export interface AntiNukeOverview extends AntiNukeSettings {
	/** What the bot lacks to watch and contain, by discord.js's own names. */
	botMissing: string[];
	incidents: AntiNukeIncident[];
	/** When the server-wide alarm ends, or null while it is not raised. */
	alarmUntil: string | null;
}

const trusted = z.array(snowflake).max(ANTI_NUKE_LIMITS.maxTrusted);

export const antiNukePatch = z
	.object({
		enabled: z.boolean().optional(),
		tier: z.enum(ANTI_NUKE_TIERS).optional(),
		alertChannelId: snowflake.nullable().optional(),
		trustedUserIds: trusted.optional(),
		trustedRoleIds: trusted.optional(),
		autoUndo: z.boolean().optional(),
	})
	.strict()
	.refine((patch) => Object.values(patch).some((value) => value !== undefined), "nothing to change");

export type AntiNukePatch = z.infer<typeof antiNukePatch>;

export function isAntiNukeTier(value: unknown): value is AntiNukeTier {
	return typeof value === "string" && (ANTI_NUKE_TIERS as readonly string[]).includes(value);
}

export const incidentParams = z.object({
	guildId: z.string().regex(/^\d{17,20}$/, "must be a Discord ID"),
	incidentId: z.string().regex(/^[a-f0-9]{24}$/, "is not an incident ID"),
});

/** The health check, in the order it is read: what stops anything working first, then what weakens it. */
export const HEALTH_KEYS = [
	"botRole",
	"botPermissions",
	"watchdog",
	"alerts",
	"everyone",
	"staff",
	"powerfulRoles",
	"commandsHidden",
] as const;

export type HealthKey = (typeof HEALTH_KEYS)[number];

export const HEALTH_LEVELS = ["ok", "info", "warn", "bad"] as const;

export type HealthLevel = (typeof HEALTH_LEVELS)[number];

/** One line of the health check, as data each surface words for itself. */
export interface HealthCheck {
	key: HealthKey;
	level: HealthLevel;
	roleIds: string[];
	permissions: string[];
	/** For commandsHidden: each staff role and the moderation commands it cannot see in the slash menu. */
	hidden: { roleId: string; commands: string[] }[];
}

export interface AntiNukeHealth {
	checks: HealthCheck[];
	/** The worst level any check reached. */
	worst: HealthLevel;
}

export function worstLevel(checks: readonly Pick<HealthCheck, "level">[]): HealthLevel {
	return checks.reduce<HealthLevel>(
		(worst, check) => (HEALTH_LEVELS.indexOf(check.level) > HEALTH_LEVELS.indexOf(worst) ? check.level : worst),
		"ok",
	);
}
