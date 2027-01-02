import { getStaffSettings, type StoredStaffSettings } from "@database/repositories/staffRepository";
import { STAFF_COMMANDS } from "@lib/staff/staff.constants";
import {
	DEFAULT_STAFF,
	isStaffLevel,
	LIMITED_ACTIONS,
	levelReaches,
	STAFF_ACTION_PERMISSION,
	STAFF_ACTIONS,
	STAFF_LEVELS,
	STAFF_LIMITS,
	type StaffAction,
	staffLevelOf,
	type StaffSettings,
} from "@testify/shared";

/** A record missing a level or an action, or holding one no list offers, reads as the default for it. */
export function normaliseStaff(stored: StoredStaffSettings | null): StaffSettings {
	const levels = Object.fromEntries(
		STAFF_LEVELS.map((level) => [level, [...(stored?.levels[level] ?? [])]]),
	) as StaffSettings["levels"];
	const actions = Object.fromEntries(
		STAFF_ACTIONS.map((action) => {
			const stored_ = stored?.actions[action];
			return [action, isStaffLevel(stored_) ? stored_ : DEFAULT_STAFF.actions[action]];
		}),
	) as StaffSettings["actions"];

	const limits = Object.fromEntries(
		LIMITED_ACTIONS.map((action) => {
			const given = stored?.limits?.[action];
			const valid = Number.isInteger(given) && given !== undefined && given >= 0 && given <= STAFF_LIMITS.maxPerWindow;
			return [action, valid ? given : DEFAULT_STAFF.limits[action]];
		}),
	) as StaffSettings["limits"];

	return {
		enabled: stored?.enabled ?? DEFAULT_STAFF.enabled,
		levels,
		actions,
		limits,
		requestChannelId: stored?.requestChannelId ?? null,
	};
}

export async function readStaffSettings(guildId: string): Promise<StaffSettings> {
	return normaliseStaff(await getStaffSettings(guildId));
}

/** The action a command run stands for, a subcommand's own entry first. */
export function staffActionFor(command: string, subcommand?: string | null): StaffAction | null {
	const own = subcommand ? STAFF_COMMANDS[`${command} ${subcommand}`] : undefined;
	return own ?? STAFF_COMMANDS[command] ?? null;
}

/** Whether a staff level, whatever Discord's own permissions say, lets these roles take an action. */
export function levelAllows(settings: StaffSettings, roleIds: readonly string[], action: StaffAction): boolean {
	const held = staffLevelOf(roleIds, settings.levels);
	return settings.enabled && held !== null && levelReaches(held, settings.actions[action]);
}

/** Whether a level stands in for this permission, for a rule that asks a permission rather than an action. */
export async function levelHolds(guildId: string, roleIds: readonly string[], permission: string): Promise<boolean> {
	const actions = STAFF_ACTIONS.filter((action) => STAFF_ACTION_PERMISSION[action] === permission);
	if (actions.length === 0) return false;

	const settings = await readStaffSettings(guildId);
	return actions.some((action) => levelAllows(settings, roleIds, action));
}

/** What is still missing once a staff level stands in for the one permission its action covers. */
export function stillMissing(
	settings: StaffSettings,
	roleIds: readonly string[],
	action: StaffAction | null,
	missing: readonly string[],
): string[] {
	if (action === null || !levelAllows(settings, roleIds, action)) return [...missing];

	return missing.filter((permission) => permission !== STAFF_ACTION_PERMISSION[action]);
}

/** Whether a staff level covers every permission this member lacks for this command, in this server. */
export async function staffCovers(options: {
	guildId: string | null;
	roleIds: readonly string[];
	command: string;
	subcommand?: string | null | undefined;
	missing: readonly string[];
}): Promise<boolean> {
	const action = staffActionFor(options.command, options.subcommand);
	if (options.guildId === null || action === null || options.missing.length === 0) return false;

	const settings = await readStaffSettings(options.guildId);
	return stillMissing(settings, options.roleIds, action, options.missing).length === 0;
}
