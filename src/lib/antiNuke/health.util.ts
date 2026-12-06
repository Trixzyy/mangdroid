import { ApplicationCommandPermissionType, type Guild, PermissionsBitField, type Role } from "discord.js";
import { type TestifyClient } from "@core/client";
import { readAntiNuke, WATCHDOG_NEEDS } from "@lib/antiNuke/antiNukeSettings.util";
import { STAFF_COMMANDS } from "@lib/staff/staff.constants";
import { readStaffSettings } from "@lib/staff/staffAccess.util";
import {
	type AntiNukeHealth,
	type AntiNukeSettings,
	DANGEROUS_PERMISSIONS,
	type HealthCheck,
	levelReaches,
	STAFF_LEVELS,
	type StaffLevel,
	type StaffSettings,
	worstLevel,
} from "@testify/shared";

/** One command permission override, as Discord hands it back. */
export interface Override {
	id: string;
	type: ApplicationCommandPermissionType;
	permission: boolean;
}

/** Overrides by command id, plus the app-wide ones under the application's own id. */
export type Overrides = ReadonlyMap<string, readonly Override[]>;

/** A command as the health check needs it: its id and the permissions Discord shows it to by default. */
export interface Registered {
	name: string;
	id: string;
	defaultPermissions: bigint | null;
}

const line = (check: Partial<HealthCheck> & Pick<HealthCheck, "key" | "level">): HealthCheck => ({
	roleIds: [],
	permissions: [],
	hidden: [],
	...check,
});

const dangerous = (role: Pick<Role, "permissions">): string[] =>
	new PermissionsBitField(role.permissions.bitfield)
		.toArray()
		.filter((name) => (DANGEROUS_PERMISSIONS as readonly string[]).includes(name));

function staffRoles(staff: StaffSettings): Map<string, StaffLevel> {
	const held = new Map<string, StaffLevel>();
	for (const level of STAFF_LEVELS) for (const roleId of staff.levels[level]) held.set(roleId, level);
	return held;
}

/** Whether a role sees a command in the slash menu: an override for the role, then for everybody, then the default. */
export function roleSees(role: Role, command: Registered, overrides: Overrides, applicationId: string): boolean {
	const decide = (list: readonly Override[] | undefined, id: string) =>
		list?.find((each) => each.type === ApplicationCommandPermissionType.Role && each.id === id)?.permission;
	const own = overrides.get(command.id);
	const app = overrides.get(applicationId);
	const forRole = decide(own, role.id) ?? decide(app, role.id);
	if (forRole !== undefined) return forRole;
	const forEveryone = decide(own, role.guild.id) ?? decide(app, role.guild.id);
	if (forEveryone !== undefined) return forEveryone;

	if (command.defaultPermissions === null) return true;
	const held = role.permissions;
	return held.has("Administrator") || held.has(command.defaultPermissions);
}

/** The moderation commands each staff role is given by its level but cannot see in the slash menu. */
export function hiddenCommands(
	guild: Guild,
	staff: StaffSettings,
	registered: readonly Registered[],
	overrides: Overrides,
	applicationId: string,
): HealthCheck["hidden"] {
	return [...staffRoles(staff)].flatMap(([roleId, level]) => {
		const role = guild.roles.cache.get(roleId);
		if (role === undefined) return [];
		const commands = registered
			.filter((command) => {
				const action = STAFF_COMMANDS[command.name];
				return action !== undefined && levelReaches(level, staff.actions[action]);
			})
			.filter((command) => !roleSees(role, command, overrides, applicationId))
			.map((command) => command.name);
		return commands.length === 0 ? [] : [{ roleId, commands }];
	});
}

/** Everything the check reads that is not a setting, so it can be judged without Discord in a test. */
export interface HealthInputs {
	antiNuke: AntiNukeSettings;
	staff: StaffSettings;
	registered: readonly Registered[];
	/** Null when Discord would not list the overrides. */
	overrides: Overrides | null;
	applicationId: string;
}

export function judgeHealth(guild: Guild, inputs: HealthInputs): AntiNukeHealth {
	const me = guild.members.me;
	const top = me?.roles.highest.position ?? 0;
	const roles = [...guild.roles.cache.values()].filter((role) => role.id !== guild.id);
	const ownRole = (role: Role) => role.tags?.botId === me?.id;
	const staff = staffRoles(inputs.staff);

	const above = roles
		.filter((role) => !ownRole(role) && role.position >= top && (dangerous(role).length > 0 || staff.has(role.id)))
		.map((role) => role.id);
	const missing = me?.permissions.missing(new PermissionsBitField([...WATCHDOG_NEEDS])) ?? [...WATCHDOG_NEEDS];
	const everyone = guild.roles.cache.get(guild.id);
	const everyoneDanger = everyone === undefined ? [] : dangerous(everyone);
	const powerful = roles.filter((role) => !role.managed && dangerous(role).length > 0).map((role) => role.id);
	const staffPowerful = powerful.filter((roleId) => staff.has(roleId));

	const checks: HealthCheck[] = [
		line({ key: "botRole", level: above.length > 0 ? "bad" : "ok", roleIds: above }),
		line({ key: "botPermissions", level: missing.length > 0 ? "bad" : "ok", permissions: missing }),
		line({ key: "watchdog", level: inputs.antiNuke.enabled ? "ok" : "warn" }),
		line({ key: "alerts", level: inputs.antiNuke.alertChannelId === null ? "warn" : "ok" }),
		line({ key: "everyone", level: everyoneDanger.length > 0 ? "bad" : "ok", permissions: everyoneDanger }),
		line({ key: "staff", level: inputs.staff.enabled ? "ok" : "info" }),
		line({
			key: "powerfulRoles",
			level: inputs.staff.enabled && staffPowerful.length > 0 ? "warn" : "info",
			roleIds: inputs.staff.enabled ? staffPowerful : powerful,
		}),
	];

	if (inputs.staff.enabled) {
		if (inputs.overrides === null) {
			checks.push(line({ key: "commandsHidden", level: "info" }));
		} else {
			const hidden = hiddenCommands(guild, inputs.staff, inputs.registered, inputs.overrides, inputs.applicationId);
			checks.push(line({ key: "commandsHidden", level: hidden.length > 0 ? "warn" : "ok", hidden }));
		}
	}

	return { checks, worst: worstLevel(checks) };
}

/** The bot's moderation commands as Discord holds them, globally or in the development server. */
function registeredCommands(client: TestifyClient, guild: Guild): Registered[] {
	const all = [...(client.application?.commands.cache.values() ?? []), ...guild.commands.cache.values()];
	return all
		.filter((command) => STAFF_COMMANDS[command.name] !== undefined)
		.map((command) => ({
			name: command.name,
			id: command.id,
			defaultPermissions: command.defaultMemberPermissions?.bitfield ?? null,
		}));
}

async function readOverrides(guild: Guild): Promise<Overrides | null> {
	try {
		const fetched = await guild.commands.permissions.fetch({});
		return new Map([...fetched].map(([id, list]) => [id, list.map((each) => ({ ...each }))]));
	} catch {
		return null;
	}
}

export async function readAntiNukeHealth(client: TestifyClient, guild: Guild): Promise<AntiNukeHealth> {
	if (client.application !== null && client.application.commands.cache.size === 0) {
		await client.application.commands.fetch().catch(() => undefined);
	}
	const [antiNuke, staff, overrides] = await Promise.all([
		readAntiNuke(guild.id),
		readStaffSettings(guild.id),
		readOverrides(guild),
	]);
	return judgeHealth(guild, {
		antiNuke,
		staff,
		registered: registeredCommands(client, guild),
		overrides,
		applicationId: client.application?.id ?? client.user?.id ?? "",
	});
}
