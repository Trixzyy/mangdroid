import { z } from "zod";
import { snowflake } from "./schemas";

/** Staff levels let a server give moderators the bot's commands without Discord's own Ban, Kick and Manage Roles. */

export const STAFF_LEVELS = ["helper", "moderator", "senior", "admin"] as const;

export type StaffLevel = (typeof STAFF_LEVELS)[number];

/** What a level can be allowed to do through the bot, each standing in for one Discord permission. */
export const STAFF_ACTIONS = [
	"warn",
	"timeout",
	"cases",
	"purge",
	"nickname",
	"kick",
	"lock",
	"slowmode",
	"ban",
	"unban",
	"softban",
	"roles",
] as const;

export type StaffAction = (typeof STAFF_ACTIONS)[number];

/** The Discord permission each action stands in for, by discord.js's own name for it. */
export const STAFF_ACTION_PERMISSION: Readonly<Record<StaffAction, string>> = {
	warn: "ModerateMembers",
	timeout: "ModerateMembers",
	cases: "ModerateMembers",
	purge: "ManageMessages",
	nickname: "ManageNicknames",
	kick: "KickMembers",
	lock: "ManageChannels",
	slowmode: "ManageChannels",
	ban: "BanMembers",
	unban: "BanMembers",
	softban: "BanMembers",
	roles: "ManageRoles",
};

/** The actions counted per person, which past the limit become a request another member of staff approves. */
export const LIMITED_ACTIONS = ["ban", "kick", "softban", "timeout", "roles"] as const;

export type LimitedAction = (typeof LIMITED_ACTIONS)[number];

export const STAFF_LIMITS = {
	/** Roles per level; a server needs a handful, and the panel's role menu shows them pre-ticked. */
	rolesPerLevel: 10,
	/** The window each person's actions are counted over. */
	windowMinutes: 10,
	/** The highest limit a server may set; 0 means the action is not counted. */
	maxPerWindow: 100,
	/** Administrator and the admin level are counted too, against this many times the limit. */
	adminMultiplier: 2,
	/** How long a request waits for somebody to approve it. */
	requestMinutes: 15,
	/** Refused or expired requests within the hour that suspend the person who made them. */
	strikesToSuspend: 3,
	strikeWindowMinutes: 60,
} as const;

export const DEFAULT_STAFF_LIMITS: Readonly<Record<LimitedAction, number>> = {
	ban: 3,
	kick: 5,
	softban: 3,
	timeout: 10,
	roles: 10,
};

export interface StaffSettings {
	enabled: boolean;
	/** The roles that hold each level; a member takes the highest level any of their roles holds. */
	levels: Record<StaffLevel, string[]>;
	/** The lowest level that may take each action. */
	actions: Record<StaffAction, StaffLevel>;
	/** How many of each counted action one person may take in the window; 0 counts nothing. */
	limits: Record<LimitedAction, number>;
	/** Where a request past the limit is posted for approval; with none, the action is refused until the window passes. */
	requestChannelId: string | null;
}

export const DEFAULT_STAFF_ACTIONS: Readonly<Record<StaffAction, StaffLevel>> = {
	warn: "helper",
	timeout: "helper",
	cases: "helper",
	purge: "moderator",
	nickname: "moderator",
	kick: "moderator",
	lock: "moderator",
	slowmode: "moderator",
	ban: "senior",
	unban: "senior",
	softban: "senior",
	roles: "admin",
};

export const DEFAULT_STAFF: StaffSettings = {
	enabled: false,
	levels: { helper: [], moderator: [], senior: [], admin: [] },
	actions: { ...DEFAULT_STAFF_ACTIONS },
	limits: { ...DEFAULT_STAFF_LIMITS },
	requestChannelId: null,
};

export interface StaffSuspension {
	userId: string;
	username: string;
	at: string;
}

export interface StaffOverview extends StaffSettings {
	/** Roles a level names that sit at or above the bot's own, so the bot could not act against their holders. */
	aboveBot: string[];
	/** Roles a level names that still hold the Discord permission the bot is standing in for. */
	stillHolding: { roleId: string; permissions: string[] }[];
	/** Staff whose use of the bot's moderation commands is suspended until an admin lifts it. */
	suspended: StaffSuspension[];
}

const roleList = z.array(snowflake).max(STAFF_LIMITS.rolesPerLevel);
const level = z.enum(STAFF_LEVELS);
const limit = z.number().int().min(0).max(STAFF_LIMITS.maxPerWindow);

export const staffPatch = z
	.object({
		enabled: z.boolean().optional(),
		levels: z
			.strictObject({ helper: roleList, moderator: roleList, senior: roleList, admin: roleList })
			.partial()
			.optional(),
		actions: z
			.strictObject(
				Object.fromEntries(STAFF_ACTIONS.map((action) => [action, level])) as Record<StaffAction, typeof level>,
			)
			.partial()
			.optional(),
		limits: z
			.strictObject(
				Object.fromEntries(LIMITED_ACTIONS.map((action) => [action, limit])) as Record<LimitedAction, typeof limit>,
			)
			.partial()
			.optional(),
		requestChannelId: snowflake.nullable().optional(),
	})
	.refine((patch) => Object.values(patch).some((value) => value !== undefined), "nothing to change");

export type StaffPatch = z.infer<typeof staffPatch>;

export function isStaffLevel(value: unknown): value is StaffLevel {
	return typeof value === "string" && (STAFF_LEVELS as readonly string[]).includes(value);
}

export function isStaffAction(value: unknown): value is StaffAction {
	return typeof value === "string" && (STAFF_ACTIONS as readonly string[]).includes(value);
}

/** The highest level any of these roles holds, or null for somebody who is not staff. */
export function staffLevelOf(roleIds: readonly string[], levels: StaffSettings["levels"]): StaffLevel | null {
	for (const candidate of [...STAFF_LEVELS].reverse()) {
		if (levels[candidate].some((roleId) => roleIds.includes(roleId))) return candidate;
	}
	return null;
}

export function isLimitedAction(value: unknown): value is LimitedAction {
	return typeof value === "string" && (LIMITED_ACTIONS as readonly string[]).includes(value);
}

export function levelReaches(held: StaffLevel, needed: StaffLevel): boolean {
	return STAFF_LEVELS.indexOf(held) >= STAFF_LEVELS.indexOf(needed);
}

/** The actions a level may take, in the order they are listed. */
export function actionsOf(held: StaffLevel, actions: StaffSettings["actions"]): StaffAction[] {
	return STAFF_ACTIONS.filter((action) => levelReaches(held, actions[action]));
}
