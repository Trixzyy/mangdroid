import {
	ApplicationCommandPermissionType,
	Collection,
	type Guild,
	PermissionFlagsBits,
	PermissionsBitField,
	type PermissionResolvable,
} from "discord.js";
import { getAntiNukeSettings } from "@database/repositories/antiNukeRepository";
import { getStaffSettings } from "@database/repositories/staffRepository";
import {
	type HealthInputs,
	hiddenCommands,
	judgeHealth,
	type Override,
	readAntiNukeHealth,
	type Registered,
	roleSees,
} from "@lib/antiNuke/health.util";
import { healthLine, healthPanel } from "@lib/antiNuke/healthPanel.util";
import { DEFAULT_ANTI_NUKE, DEFAULT_STAFF, HEALTH_KEYS, type HealthCheck, type StaffSettings } from "@testify/shared";
import { textOf } from "@tests/helpers/containers";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/antiNukeRepository", () => ({ getAntiNukeSettings: jest.fn() }));
jest.mock("@database/repositories/antiNukeIncidentRepository", () => ({ listIncidents: jest.fn(() => []) }));
jest.mock("@database/repositories/staffRepository", () => ({ getStaffSettings: jest.fn() }));

const GUILD = "900000000000000001";
const BOT = "100000000000000009";
const APP = "100000000000000008";
const MODS = "300000000000000001";
const ADMINS = "300000000000000002";
const BOT_ROLE = "300000000000000003";
const LOUD = "300000000000000004";

interface RoleSpec {
	id: string;
	position: number;
	permissions?: PermissionResolvable;
	managed?: boolean;
	botId?: string;
}

function guildOf(
	specs: RoleSpec[],
	botTop = 5,
	botPermissions: PermissionResolvable = PermissionFlagsBits.Administrator,
) {
	const guild = { id: GUILD } as { id: string; roles: unknown; members: unknown; commands: unknown };
	const roles = new Collection(
		specs.map((spec) => [
			spec.id,
			{
				id: spec.id,
				position: spec.position,
				managed: spec.managed ?? false,
				tags: spec.botId === undefined ? null : { botId: spec.botId },
				permissions: new PermissionsBitField(spec.permissions ?? 0n),
				guild,
			},
		]),
	);
	guild.roles = { cache: roles };
	guild.members = {
		me: { id: BOT, roles: { highest: { position: botTop } }, permissions: new PermissionsBitField(botPermissions) },
	};
	guild.commands = {
		cache: new Collection(),
		permissions: { fetch: jest.fn(() => Promise.resolve(new Collection())) },
	};
	return guild as unknown as Guild;
}

const BASE: RoleSpec[] = [
	{ id: GUILD, position: 0 },
	{ id: MODS, position: 2 },
	{ id: BOT_ROLE, position: 5, permissions: PermissionFlagsBits.Administrator, managed: true, botId: BOT },
];

const staffOn = (patch: Partial<StaffSettings> = {}): StaffSettings => ({
	...DEFAULT_STAFF,
	enabled: true,
	levels: { helper: [], moderator: [MODS], senior: [], admin: [] },
	...patch,
});

const inputs = (patch: Partial<HealthInputs> = {}): HealthInputs => ({
	antiNuke: { ...DEFAULT_ANTI_NUKE, alertChannelId: "200000000000000001" },
	staff: DEFAULT_STAFF,
	registered: [],
	overrides: new Map(),
	applicationId: APP,
	...patch,
});

const levels = (checks: HealthCheck[]) => Object.fromEntries(checks.map((check) => [check.key, check.level]));

const KICK: Registered = {
	name: "kick",
	id: "500000000000000001",
	defaultPermissions: PermissionFlagsBits.KickMembers,
};
const BAN: Registered = { name: "ban", id: "500000000000000002", defaultPermissions: PermissionFlagsBits.BanMembers };
const WARN: Registered = { name: "warn", id: "500000000000000003", defaultPermissions: null };

const role = (guild: Guild, id: string) => guild.roles.cache.get(id)!;
const rule = (id: string, permission: boolean): Override => ({
	id,
	type: ApplicationCommandPermissionType.Role,
	permission,
});

beforeEach(() => {
	jest.clearAllMocks();
});

describe("judgeHealth", () => {
	it("passes a server set up well, and leaves out what only matters with staff levels on", () => {
		const health = judgeHealth(guildOf(BASE), inputs());

		expect(levels(health.checks)).toEqual({
			botRole: "ok",
			botPermissions: "ok",
			watchdog: "ok",
			alerts: "ok",
			everyone: "ok",
			staff: "info",
			powerfulRoles: "info",
		});
		expect(health.worst).toBe("info");
	});

	/** A role above the bot's is the one gap anti-nuke cannot close itself: it cannot strip or ban that role's holders. */
	it("fails a dangerous or staff role at or above the bot's, but never the bot's own role", () => {
		const guild = guildOf([
			...BASE,
			{ id: ADMINS, position: 7, permissions: PermissionFlagsBits.BanMembers },
			{ id: LOUD, position: 6 },
		]);
		const health = judgeHealth(guild, inputs({ staff: staffOn({ levels: { ...staffOn().levels, admin: [LOUD] } }) }));

		const botRole = health.checks.find((check) => check.key === "botRole");
		expect(botRole).toMatchObject({ level: "bad", roleIds: [ADMINS, LOUD] });
		expect(health.worst).toBe("bad");
	});

	it("names the permissions the bot lacks, what @everyone should not hold, and a watchdog that is off", () => {
		const guild = guildOf(
			[{ id: GUILD, position: 0, permissions: PermissionFlagsBits.MentionEveryone | PermissionFlagsBits.BanMembers }],
			1,
			PermissionFlagsBits.ManageRoles,
		);
		const health = judgeHealth(guild, inputs({ antiNuke: { ...DEFAULT_ANTI_NUKE, enabled: false } }));
		const byKey = Object.fromEntries(health.checks.map((check) => [check.key, check]));

		expect(byKey.botPermissions?.level).toBe("bad");
		expect(byKey.botPermissions?.permissions).toContain("ViewAuditLog");
		expect(byKey.botPermissions?.permissions).not.toContain("ManageRoles");
		expect(byKey.everyone).toMatchObject({ level: "bad", permissions: ["BanMembers"] });
		expect(byKey.watchdog?.level).toBe("warn");
		expect(byKey.alerts?.level).toBe("warn");
	});

	it("treats a bot with no member of its own as missing everything", () => {
		const guild = guildOf(BASE);
		(guild.members as unknown as { me: null }).me = null;

		expect(judgeHealth(guild, inputs()).checks.find((check) => check.key === "botPermissions")?.level).toBe("bad");
	});

	it("lists every dangerous role with staff off, and warns only of staff roles that skip their limits with it on", () => {
		const guild = guildOf([
			...BASE,
			{ id: MODS, position: 2, permissions: PermissionFlagsBits.KickMembers },
			{ id: ADMINS, position: 3, permissions: PermissionFlagsBits.ManageGuild },
		]);

		const off = judgeHealth(guild, inputs()).checks.find((check) => check.key === "powerfulRoles");
		expect(off).toMatchObject({ level: "info", roleIds: [MODS, ADMINS] });

		const on = judgeHealth(guild, inputs({ staff: staffOn() })).checks.find((check) => check.key === "powerfulRoles");
		expect(on).toMatchObject({ level: "warn", roleIds: [MODS] });
	});

	it("says when the command permissions could not be read, and when every staff role sees its commands", () => {
		const guild = guildOf(BASE);

		const unread = judgeHealth(guild, inputs({ staff: staffOn(), overrides: null }));
		expect(unread.checks.at(-1)).toMatchObject({ key: "commandsHidden", level: "info" });

		const seen = judgeHealth(guild, inputs({ staff: staffOn(), registered: [WARN] }));
		expect(seen.checks.at(-1)).toMatchObject({ key: "commandsHidden", level: "ok", hidden: [] });
		expect(seen.checks.map((check) => check.key)).toEqual([...HEALTH_KEYS]);
	});

	/** A moderator given /kick by their level who cannot see it in the menu would think staff levels are broken. */
	it("warns of a staff role that cannot see a command its level gives it", () => {
		const health = judgeHealth(guildOf(BASE), inputs({ staff: staffOn(), registered: [KICK, BAN, WARN] }));

		expect(health.checks.at(-1)).toMatchObject({
			key: "commandsHidden",
			level: "warn",
			hidden: [{ roleId: MODS, commands: ["kick"] }],
		});
	});
});

describe("roleSees", () => {
	it("reads the role's override, then everybody's, command first, then the default permissions", () => {
		const guild = guildOf([...BASE, { id: ADMINS, position: 3, permissions: PermissionFlagsBits.Administrator }]);
		const mods = role(guild, MODS);
		const sees = (overrides: [string, Override[]][], command = KICK, who = mods) =>
			roleSees(who, command, new Map(overrides), APP);

		expect(sees([])).toBe(false);
		expect(sees([], WARN)).toBe(true);
		expect(sees([], KICK, role(guild, ADMINS))).toBe(true);
		expect(sees([[KICK.id, [rule(MODS, true)]]])).toBe(true);
		expect(sees([[APP, [rule(MODS, true)]]])).toBe(true);
		expect(
			sees([
				[KICK.id, [rule(MODS, false)]],
				[APP, [rule(MODS, true)]],
			]),
		).toBe(false);
		expect(sees([[APP, [rule(GUILD, true)]]])).toBe(true);
		expect(sees([[KICK.id, [rule(GUILD, false)]]], WARN)).toBe(true);
		expect(sees([[WARN.id, [rule(GUILD, false)]]], WARN)).toBe(false);
		expect(sees([[KICK.id, [{ id: MODS, type: ApplicationCommandPermissionType.User, permission: true }]]])).toBe(
			false,
		);
	});
});

describe("hiddenCommands", () => {
	it("skips a staff role that has been deleted", () => {
		const staff = staffOn({ levels: { helper: ["300000000000000099"], moderator: [], senior: [], admin: [] } });
		expect(hiddenCommands(guildOf(BASE), staff, [KICK], new Map(), APP)).toEqual([]);
	});
});

describe("readAntiNukeHealth", () => {
	it("reads the settings, the registered commands and their overrides, fetching commands Discord has not sent yet", async () => {
		jest.mocked(getAntiNukeSettings).mockResolvedValue(null);
		jest.mocked(getStaffSettings).mockResolvedValue({ guildId: GUILD, ...staffOn() } as never);
		const guild = guildOf(BASE);
		const fetched = new Collection([[KICK.id, [rule(MODS, true)]]]);
		(guild.commands as unknown as { permissions: { fetch: jest.Mock } }).permissions.fetch.mockResolvedValue(fetched);
		const appCommands = new Collection<string, unknown>();
		const fetch = jest.fn(() => {
			appCommands.set(KICK.id, {
				name: "kick",
				id: KICK.id,
				defaultMemberPermissions: new PermissionsBitField(PermissionFlagsBits.KickMembers),
			});
			appCommands.set("500000000000000010", { name: "help", id: "500000000000000010", defaultMemberPermissions: null });
			return Promise.resolve();
		});
		const client = createMockClient({ application: { id: APP, commands: { cache: appCommands, fetch } } } as never);

		const health = await readAntiNukeHealth(client, guild);

		expect(fetch).toHaveBeenCalled();
		expect(health.checks.find((check) => check.key === "commandsHidden")).toMatchObject({ level: "ok" });
		expect(health.checks.find((check) => check.key === "watchdog")?.level).toBe("ok");
	});

	it("reports the overrides unread when Discord refuses to list them", async () => {
		jest.mocked(getAntiNukeSettings).mockResolvedValue(null);
		jest.mocked(getStaffSettings).mockResolvedValue({ guildId: GUILD, ...staffOn() } as never);
		const guild = guildOf(BASE);
		(guild.commands as unknown as { permissions: { fetch: jest.Mock } }).permissions.fetch.mockRejectedValue(
			new Error("Missing Access"),
		);
		const client = createMockClient({ application: null, user: { id: BOT } } as never);

		const health = await readAntiNukeHealth(client, guild);

		expect(health.checks.at(-1)).toMatchObject({ key: "commandsHidden", level: "info" });
	});
});

describe("the health panel", () => {
	const check = (
		key: HealthCheck["key"],
		level: HealthCheck["level"],
		extra: Partial<HealthCheck> = {},
	): HealthCheck => ({
		key,
		level,
		roleIds: [],
		permissions: [],
		hidden: [],
		...extra,
	});

	it("words every check at every level, naming the role, the permission or the command", () => {
		const rows: [string, HealthCheck, RegExp][] = [
			["botRole ok", check("botRole", "ok"), /sits above every staff role/],
			["botRole bad", check("botRole", "bad", { roleIds: [ADMINS] }), new RegExp(`<@&${ADMINS}>`)],
			["permissions ok", check("botPermissions", "ok"), /every permission/],
			["permissions bad", check("botPermissions", "bad", { permissions: ["ViewAuditLog"] }), /missing ViewAuditLog/],
			["watchdog ok", check("watchdog", "ok"), /is on/],
			["watchdog off", check("watchdog", "warn"), /nothing is watched/],
			["alerts ok", check("alerts", "ok"), /posted in a channel/],
			["alerts warn", check("alerts", "warn"), /only reach the owner/],
			["everyone ok", check("everyone", "ok"), /no dangerous/],
			["everyone bad", check("everyone", "bad", { permissions: ["BanMembers"] }), /holds BanMembers/],
			["staff ok", check("staff", "ok"), /are on/],
			["staff off", check("staff", "info"), /are off/],
			["powerful warn", check("powerfulRoles", "warn", { roleIds: [MODS] }), /skip the limits/],
			["powerful none", check("powerfulRoles", "info"), /No role holds/],
			["powerful some", check("powerfulRoles", "info", { roleIds: [MODS] }), /keep the list short/],
			["commands info", check("commandsHidden", "info"), /could not read/],
			["commands ok", check("commandsHidden", "ok"), /can see the commands/],
			[
				"commands warn",
				check("commandsHidden", "warn", { hidden: [{ roleId: MODS, commands: ["ban", "kick"] }] }),
				/cannot see \/ban, \/kick/,
			],
		];
		expect(rows.filter(([, given, expected]) => !expected.test(healthLine(given))).map(([row]) => row)).toEqual([]);
	});

	/** The panel names roles, and a prefix run posts it where everybody can see, so a mention must ping nobody. */
	it("leads with the verdict, pings nobody, and offers a way back to the settings for its owner", () => {
		const owner = "100000000000000001";
		const message = (worst: HealthCheck["level"]) =>
			healthPanel({ worst, checks: [check("botRole", "bad", { roleIds: [ADMINS] })] }, owner);

		expect(message("bad").allowedMentions).toEqual({ parse: [] });
		expect(textOf(message("bad"))).toContain("Fix the ❌ lines first");
		expect(textOf(message("warn"))).toContain("would make it stronger");
		expect(textOf(message("ok"))).toContain("Everything anti-nuke needs is in place");
		expect(JSON.stringify(message("ok").components)).toContain(`antinuke:settings:${owner}`);
	});
});
