import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import economy from "@commands/economy/economy.command";
import lottery from "@commands/economy/lottery.command";
import {
	checkCommand,
	checkContextMenu,
	checkMusicControl,
	clearCooldowns,
	OWNER_ONLY_REFUSAL,
	refusalText,
	runChecks,
} from "@core/checks";
import { type Command, defineCommand, dispatch } from "@core/command";
import { PrefixInteraction } from "@core/prefix";
import { refusalEmbed } from "@lib/discord/embeds.util";
import {
	createMockChannel,
	createMockClient,
	createMockGuild,
	createMockInteraction,
	createMockMember,
	createMockMessage,
	OWNER_ID,
	USER_ID,
} from "@tests/helpers/mocks";

const findBlacklistEntry = jest.fn<Promise<{ reason: string; createdAt?: Date } | null>, []>(() =>
	Promise.resolve(null),
);

jest.mock("@database/repositories/staffRequestRepository", () => ({
	findSuspension: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/staffRepository", () => ({
	getStaffSettings: jest.fn(() =>
		Promise.resolve({
			enabled: true,
			levels: { helper: ["300000000000000001"], senior: ["300000000000000003"] },
			actions: {},
		}),
	),
}));
jest.mock("@database/repositories/blacklistRepository", () => ({
	findBlacklistEntry: () => findBlacklistEntry(),
	clearBlacklistCache: jest.fn(),
}));

const offGlobally = jest.fn<Promise<string[]>, []>(() => Promise.resolve([]));
const offInGuild = jest.fn<Promise<string[]>, []>(() => Promise.resolve([]));

jest.mock("@database/repositories/commandToggleRepository", () => ({
	disabledGlobally: () => offGlobally(),
	disabledInGuild: () => offInGuild(),
	purgeCommandToggles: jest.fn(),
	clearCommandToggleCache: jest.fn(),
}));

const musicSettings = jest.fn<Promise<{ enabled: boolean; djRoleIds: string[] } | null>, []>(() =>
	Promise.resolve(null),
);

jest.mock("@database/repositories/musicSettingsRepository", () => ({
	getMusicSettings: () => musicSettings(),
	saveMusicSettings: jest.fn(),
	clearMusicSettingsCache: jest.fn(),
	purgeMusicSettings: jest.fn(),
}));

const antiLink = jest.fn<Promise<{ bypassPermission: string } | null>, []>(() => Promise.resolve(null));

jest.mock("@database/repositories/antiLinkRepository", () => ({
	getAntiLink: () => antiLink(),
	purgeAntiLink: jest.fn(),
}));

const plain = defineCommand({ name: "ping", description: "Pings.", category: "info", run: jest.fn() });

const music = defineCommand({
	name: "music",
	description: "Controls the player.",
	category: "music",
	subcommands: [
		{ name: "skip", description: "Skips.", run: jest.fn() },
		{
			name: "system",
			description: "Settings.",
			permissions: [PermissionFlagsBits.ManageGuild],
			run: jest.fn(),
		},
	],
});

/** `permissions` as a bitfield string is the shape an uncached member arrives in. */
function memberWith(permissions: bigint, roles: string[] = []): { member: never } {
	return { member: { permissions: permissions.toString(), roles } as never };
}

// `mockResolvedValue` outlives the test that set it, so every suite below starts from the same answers.
beforeEach(() => {
	clearCooldowns();
	findBlacklistEntry.mockResolvedValue(null);
	offGlobally.mockResolvedValue([]);
	offInGuild.mockResolvedValue([]);
	musicSettings.mockResolvedValue(null);
	antiLink.mockResolvedValue(null);
});

/** A server where the bot itself holds no permissions at all. */
function withPowerlessBot(): ReturnType<typeof createMockInteraction> {
	const me = createMockMember({ permissions: new PermissionsBitField(0n) });
	return createMockInteraction({ overrides: { guild: createMockGuild({ members: { me } as never }) } });
}

describe("runChecks", () => {
	it("lets an ordinary command through", async () => {
		expect(await runChecks(createMockInteraction(), plain, createMockClient())).toBeNull();
	});

	/** A bare "blocked, reason: x" line left people unsure whether the block was for one server or everywhere. */
	it("blocks a blacklisted user and says why, since when, how far it reaches and who can lift it", async () => {
		findBlacklistEntry.mockResolvedValue({ reason: "Spamming", createdAt: new Date(1_700_000_000_000) });

		const refusal = await runChecks(createMockInteraction(), plain, createMockClient());
		const built = refusalEmbed(refusal!).toJSON();
		const byName = Object.fromEntries((built.fields ?? []).map((field) => [field.name, field.value]));

		expect(built.description).toContain("You are blocked from");
		expect(built.description).toContain("any other");
		expect(byName.Reason).toBe("Spamming");
		expect(byName["Blocked since"]).toBe("<t:1700000000:D> (<t:1700000000:R>)");
		expect(byName["Think this is a mistake?"]).toContain("only way to have the block lifted");
		expect(built.description).toContain("/delete-my-data");
		expect(built.description).toContain("does not lift the block");
		expect(built.color).toBe(refusalEmbed("x").toJSON().color);
		expect(refusalText(refusal!)).toContain("**Reason:** Spamming");
	});

	/** Somebody blocked by mistake has nobody to ask unless the refusal names the owners. */
	it("names every owner Discord can find as the people to ask", async () => {
		findBlacklistEntry.mockResolvedValue({ reason: "Spamming", createdAt: new Date() });
		const client = createMockClient({
			env: { DISCORD_OWNER_IDS: ["100000000000000001", "100000000000000002", "100000000000000003"] },
			users: {
				fetch: jest.fn((id: string) =>
					id === "100000000000000003"
						? Promise.reject(new Error("Unknown User"))
						: Promise.resolve({ username: `owner${id.slice(-1)}` }),
				),
			},
		} as never);

		const refusal = await runChecks(createMockInteraction(), plain, client);
		const fields = refusalEmbed(refusal!).toJSON().fields ?? [];

		expect(fields.find((field) => field.name === "Think this is a mistake?")?.value).toContain(
			"Contact **owner1** or **owner2**, the bot's owners.",
		);
	});

	/** Deleting your own data is the one thing the blacklist does not take away, and no server can switch it off. */
	it("lets anybody delete their data, blacklisted or not, wherever commands are switched off", async () => {
		const erase = { ...plain, name: "delete-my-data" };
		findBlacklistEntry.mockResolvedValue({ reason: "Spamming", createdAt: new Date() });
		offGlobally.mockResolvedValue(["delete-my-data", "ping"]);
		offInGuild.mockResolvedValue(["delete-my-data", "ping"]);

		expect(await runChecks(createMockInteraction(), erase, createMockClient())).toBeNull();
		expect(await runChecks(createMockInteraction(), plain, createMockClient())).not.toBeNull();
	});

	it("refuses an owner-only command to anyone else", async () => {
		const command = { ...plain, ownerOnly: true };

		expect(await runChecks(createMockInteraction(), command, createMockClient())).toContain("owner");
	});

	/** A blacklisted or paused refusal used to come first, so an attempt at `/eval` went unrecorded. */
	it("records every refused owner-only attempt, whatever else would have refused it", async () => {
		const command = { ...plain, ownerOnly: true };
		const warn = jest.fn();
		findBlacklistEntry.mockResolvedValue({ reason: "Spamming" });
		const client = createMockClient({ paused: true, logger: { warn } } as never);

		expect(await runChecks(createMockInteraction(), command, client)).toBe(OWNER_ONLY_REFUSAL);
		expect(warn).toHaveBeenCalledWith(
			expect.objectContaining({ userId: USER_ID }),
			expect.stringContaining("[OWNER_COMMAND]"),
		);
	});

	it("lets an owner run an owner-only command, and records nothing", async () => {
		const command = { ...plain, ownerOnly: true };
		const warn = jest.fn();
		const interaction = createMockInteraction({ overrides: { user: { id: OWNER_ID } as never } });

		expect(await runChecks(interaction, command, createMockClient({ logger: { warn } } as never))).toBeNull();
		expect(warn).not.toHaveBeenCalled();
	});

	it("refuses a guild-only command in a direct message", async () => {
		const command = { ...plain, guildOnly: true };

		expect(await runChecks(createMockInteraction({ inGuild: false }), command, createMockClient())).toContain("server");
	});

	it("refuses an age-restricted command outside an age-restricted channel", async () => {
		const command = { ...plain, nsfw: true };

		expect(await runChecks(createMockInteraction(), command, createMockClient())).toContain("age-restricted");
	});

	it("lets an age-restricted command run in an age-restricted channel", async () => {
		const command = { ...plain, nsfw: true };
		const interaction = createMockInteraction({ overrides: { channel: createMockChannel({ nsfw: true }) } });

		expect(await runChecks(interaction, command, createMockClient())).toBeNull();
	});

	/** A thread has no age restriction of its own, so one in an age-restricted channel refused every such command. */
	it("judges a thread by the channel it is in", async () => {
		const command = { ...plain, nsfw: true };
		const inThread = (nsfw: boolean) =>
			createMockInteraction({
				overrides: {
					channel: createMockChannel({ isThread: () => true, parent: createMockChannel({ nsfw }) } as never),
				},
			});

		expect(await runChecks(inThread(true), command, createMockClient())).toBeNull();
		expect(await runChecks(inThread(false), command, createMockClient())).toContain("age-restricted");
	});

	/** Asked before the command starts, so a half-done action never reaches Discord for it to refuse. */
	it("names what the bot is missing, and lets the command run once the bot has it", async () => {
		const command = { ...plain, botPermissions: [PermissionFlagsBits.ManageRoles] };

		expect(await runChecks(withPowerlessBot(), command, createMockClient())).toMatch(/I need.*manage roles/);
		expect(await runChecks(createMockInteraction(), command, createMockClient())).toBeNull();
	});

	it("names the permissions the user is missing", async () => {
		const command = { ...plain, permissions: [PermissionFlagsBits.BanMembers] };
		const interaction = createMockInteraction({
			overrides: { member: { permissions: "0" } as never },
		});

		const refusal = await runChecks(interaction, command, createMockClient());

		expect(refusal).toContain("ban members");
	});

	/** Staff levels exist so a moderator can ban through the bot without holding Discord's own Ban Members. */
	it("lets a staff level stand in for the one permission its action covers, and no further", async () => {
		const ban = { ...plain, name: "ban", permissions: [PermissionFlagsBits.BanMembers] };
		const announce = { ...plain, name: "announce", permissions: [PermissionFlagsBits.ManageGuild] };
		const asStaff = (roleId: string) =>
			createMockInteraction({
				overrides: {
					member: { permissions: "0", roles: [roleId] } as never,
					memberPermissions: new PermissionsBitField(0n),
				},
			});

		expect(await runChecks(asStaff("300000000000000003"), ban, createMockClient())).toBeNull();
		expect(await runChecks(asStaff("300000000000000001"), ban, createMockClient())).toContain("ban members");
		expect(await runChecks(asStaff("300000000000000003"), announce, createMockClient())).toContain("manage server");

		const switchedOff = createMockClient({ featuresOff: new Set(["anti-nuke"]) } as never);
		expect(await runChecks(asStaff("300000000000000003"), ban, switchedOff)).toContain("ban members");
	});

	/** A role's permission was enough even where the channel takes it away, so the bot did what Discord would not. */
	it("asks what the member may do in this channel, not what their roles give them everywhere", async () => {
		const command = { ...plain, permissions: [PermissionFlagsBits.BanMembers] };
		const interaction = createMockInteraction({
			overrides: {
				member: { permissions: String(PermissionFlagsBits.BanMembers) } as never,
				memberPermissions: new PermissionsBitField(0n),
			},
		});

		expect(await runChecks(interaction, command, createMockClient())).toContain("ban members");
	});

	it("takes a channel's override for the channel, never for the whole server", async () => {
		const overridden = (flag: bigint) =>
			createMockInteraction({
				overrides: { member: { permissions: "0" } as never, memberPermissions: new PermissionsBitField(flag) },
			});
		const roles = { ...plain, permissions: [PermissionFlagsBits.ManageRoles] };
		const messages = { ...plain, permissions: [PermissionFlagsBits.ManageMessages] };

		expect(await runChecks(overridden(PermissionFlagsBits.ManageRoles), roles, createMockClient())).toContain(
			"manage roles",
		);
		expect(await runChecks(overridden(PermissionFlagsBits.ManageMessages), messages, createMockClient())).toBeNull();
	});

	it("has no command post a link for a member who may not post one", async () => {
		antiLink.mockResolvedValue({ bypassPermission: "ManageMessages" });
		const text = { name: "note", description: "Anything.", type: "string" as const };
		const asked = (note: string, permissions = 0n) =>
			createMockInteraction({ options: { note }, overrides: memberWith(permissions) });
		const refusal = (interaction: ReturnType<typeof asked>, command: Command) =>
			runChecks(interaction, command, createMockClient());
		const link = "see https://example.com";

		expect(await refusal(asked(link), { ...plain, options: [text] })).toContain("Links are not allowed");
		expect(await refusal(asked("see you at six"), { ...plain, options: [text] })).toBeNull();
		expect(await refusal(asked(link), { ...plain, options: [{ ...text, takesLinks: true }] })).toBeNull();
		expect(await refusal(asked(link, PermissionFlagsBits.ManageMessages), { ...plain, options: [text] })).toBeNull();
	});

	it("applies a cooldown, then lets it expire", async () => {
		const command = { ...plain, cooldown: 5_000 };
		const client = createMockClient();

		expect(await runChecks(createMockInteraction(), command, client)).toBeNull();
		expect(await runChecks(createMockInteraction(), command, client)).toContain("Slow down");
	});

	it("does not put the owner on cooldown", async () => {
		const command = { ...plain, cooldown: 5_000 };
		const client = createMockClient();
		const owner = () => createMockInteraction({ overrides: { user: { id: OWNER_ID } as never } });

		expect(await runChecks(owner(), command, client)).toBeNull();
		expect(await runChecks(owner(), command, client)).toBeNull();
	});

	it("keeps cooldowns separate per user", async () => {
		const command = { ...plain, cooldown: 5_000 };
		const client = createMockClient();

		await runChecks(createMockInteraction(), command, client);
		const other = createMockInteraction({ overrides: { user: { id: USER_ID + "9" } as never } });

		expect(await runChecks(other, command, client)).toBeNull();
	});
});

describe("checkCommand", () => {
	/** A refused run is counted by its reason, so each gate has to say which one it is. */
	it("names why it refused, whichever gate refused", async () => {
		const cases: [string, () => Promise<unknown>][] = [
			["owner_only", () => checkCommand(createMockInteraction(), { ...plain, ownerOnly: true }, createMockClient())],
			["paused", () => checkCommand(createMockInteraction(), plain, createMockClient({ paused: true }))],
			[
				"blacklisted",
				() => {
					findBlacklistEntry.mockResolvedValueOnce({ reason: "Spamming", createdAt: new Date() });
					return checkCommand(createMockInteraction(), plain, createMockClient());
				},
			],
			[
				"off_everywhere",
				() => {
					offGlobally.mockResolvedValueOnce(["ping"]);
					return checkCommand(createMockInteraction(), plain, createMockClient());
				},
			],
			[
				"off_here",
				() => {
					offInGuild.mockResolvedValueOnce(["ping"]);
					return checkCommand(createMockInteraction(), plain, createMockClient());
				},
			],
			[
				"music",
				() => {
					musicSettings.mockResolvedValueOnce({ enabled: false, djRoleIds: [] });
					const skip = createMockInteraction({ subcommand: "skip" });
					return checkCommand(skip, music, createMockClient());
				},
			],
			[
				"guild_only",
				() =>
					checkCommand(createMockInteraction({ inGuild: false }), { ...plain, guildOnly: true }, createMockClient()),
			],
			["nsfw_only", () => checkCommand(createMockInteraction(), { ...plain, nsfw: true }, createMockClient())],
			[
				"you_lack",
				() =>
					checkCommand(
						createMockInteraction({ overrides: { member: { permissions: "0" } as never } }),
						{ ...plain, permissions: [PermissionFlagsBits.BanMembers] },
						createMockClient(),
					),
			],
			[
				"cooldown",
				async () => {
					const command = { ...plain, cooldown: 5_000 };
					const client = createMockClient();
					await checkCommand(createMockInteraction(), command, client);
					return checkCommand(createMockInteraction(), command, client);
				},
			],
		];

		const wrong: string[] = [];
		for (const [reason, run] of cases) {
			clearCooldowns();
			const refusal = (await run()) as { reason: string; failure: unknown } | null;
			if (refusal?.reason !== reason || refusal.failure === null) wrong.push(`${reason}: ${String(refusal?.reason)}`);
		}
		expect(wrong).toEqual([]);
		expect(await checkCommand(createMockInteraction(), plain, createMockClient())).toBeNull();
	});
});

/** This is the gate, and it runs before the command body on both surfaces. */
describe("commands that have been switched off", () => {
	beforeEach(() => {
		clearCooldowns();
		findBlacklistEntry.mockResolvedValue(null);
		offGlobally.mockResolvedValue([]);
		offInGuild.mockResolvedValue([]);
		musicSettings.mockResolvedValue(null);
	});

	/** "Switched off" read as a fault the reader could fix; it is a pause the owner chose, and it may end. */
	it("says a command the owner switched off everywhere is under maintenance for now", async () => {
		offGlobally.mockResolvedValue(["ping"]);

		const refusal = await runChecks(createMockInteraction(), plain, createMockClient());

		expect(refusal).toEqual({
			icon: "wrench",
			title: expect.stringMatching(/under maintenance/) as string,
			message: expect.stringMatching(/`\/ping` off for now\. It may come back/) as string,
		});
	});

	it("words a titled refusal as one piece of text where no heading fits", () => {
		expect(refusalText({ title: "Under maintenance", message: "Back later." })).toBe(
			"**Under maintenance**\nBack later.",
		);
		expect(refusalText("Plain.")).toBe("Plain.");
	});

	it("refuses one this server switched off", async () => {
		offInGuild.mockResolvedValue(["ping"]);

		const refusal = await runChecks(createMockInteraction(), plain, createMockClient());

		expect(refusal).toContain("this server");
	});

	/** Nobody bypasses a switch, the bot owner included. */
	it("refuses the bot owner too", async () => {
		offGlobally.mockResolvedValue(["ping"]);
		const interaction = createMockInteraction({ overrides: { user: { id: OWNER_ID } as never } });

		expect(await runChecks(interaction, plain, createMockClient())).toMatchObject({
			title: expect.stringMatching(/maintenance/) as string,
		});
	});

	it("lets a command through when a different one is off", async () => {
		offGlobally.mockResolvedValue(["ban"]);
		offInGuild.mockResolvedValue(["rank"]);

		expect(await runChecks(createMockInteraction(), plain, createMockClient())).toBeNull();
	});

	/** A server that switched off `/help` would have no way back inside Discord. */
	it("ignores a stored switch against a command the bot will not let go", async () => {
		const help = { ...plain, name: "help" };
		offGlobally.mockResolvedValue(["help"]);
		offInGuild.mockResolvedValue(["help"]);

		expect(await runChecks(createMockInteraction(), help, createMockClient())).toBeNull();
	});

	/** A direct message has no guild list to consult, and looking one up under a null id would throw. */
	it("does not consult a server list outside a server", async () => {
		const interaction = createMockInteraction({ overrides: { guildId: null, guild: null } });
		offInGuild.mockResolvedValue(["ping"]);

		expect(await runChecks(interaction, plain, createMockClient())).toBeNull();
		expect(offInGuild).not.toHaveBeenCalled();
	});
});

describe("the music system's own switch", () => {
	const skipping = { subcommand: "skip" } as const;

	it("lets music through in a server that has never configured it", async () => {
		expect(await runChecks(createMockInteraction(skipping), music, createMockClient())).toBeNull();
	});

	it("refuses every music command while the system is off", async () => {
		musicSettings.mockResolvedValue({ enabled: false, djRoleIds: [] });

		const refusal = await runChecks(createMockInteraction(skipping), music, createMockClient());

		expect(refusal).toContain("switched off");
	});

	/** Turning it off has to be reversible from inside Discord, or the server has no way back. */
	it("still lets `/music system` through while the system is off", async () => {
		musicSettings.mockResolvedValue({ enabled: false, djRoleIds: [] });
		const interaction = createMockInteraction({
			subcommand: "system",
			overrides: memberWith(PermissionsBitField.All),
		});

		expect(await runChecks(interaction, music, createMockClient())).toBeNull();
	});

	it("refuses somebody holding none of the DJ roles", async () => {
		musicSettings.mockResolvedValue({ enabled: true, djRoleIds: ["dj-role"] });
		const interaction = createMockInteraction({ ...skipping, overrides: memberWith(0n, ["other-role"]) });

		expect(await runChecks(interaction, music, createMockClient())).toContain("DJ role");
	});

	it("lets somebody holding one of them through", async () => {
		musicSettings.mockResolvedValue({ enabled: true, djRoleIds: ["dj-role"] });
		const interaction = createMockInteraction({ ...skipping, overrides: memberWith(0n, ["dj-role"]) });

		expect(await runChecks(interaction, music, createMockClient())).toBeNull();
	});

	it("never applies the gate to a command outside the music category", async () => {
		musicSettings.mockResolvedValue({ enabled: false, djRoleIds: [] });

		expect(await runChecks(createMockInteraction(), plain, createMockClient())).toBeNull();
	});
});

describe("a prefix run that names no subcommand the command has", () => {
	const role = defineCommand({
		name: "role",
		description: "Roles.",
		category: "moderation",
		cooldown: 5_000,
		subcommands: [
			{ name: "add", description: "Adds.", run: jest.fn() },
			{ name: "remove", description: "Removes.", run: jest.fn() },
		],
	});
	const typed = (command: typeof role, args: string[]) => new PrefixInteraction(createMockMessage(), command, args);

	/** `t?role @someone` threw out of the checks, so nobody was answered and the handler logged an error. */
	it("is refused with the subcommands to pick from, and costs no cooldown", async () => {
		const client = createMockClient();

		expect(await runChecks(typed(role, [`<@${USER_ID}>`]), role, client)).toBe(
			"That command needs one of these after its name: `add` or `remove`.",
		);
		expect(await runChecks(typed(role, []), role, client)).toContain("`add` or `remove`");
		expect(await runChecks(typed(role, ["add", `<@${USER_ID}>`]), role, client)).toBeNull();
	});

	/** `t?welcome` was refused, so the panel its own `run` opens was out of reach on the prefix. */
	it("runs a command's own run when nothing follows its name", async () => {
		const panel = jest.fn();
		const welcome = defineCommand({ ...role, name: "welcome", run: panel });
		const client = createMockClient();

		const bare = typed(welcome, []);
		expect(await runChecks(bare, welcome, client)).toBeNull();
		await dispatch(bare, welcome, client);
		expect(panel).toHaveBeenCalledTimes(1);
		expect(await runChecks(typed(welcome, ["nonsense"]), welcome, client)).toContain("`add` or `remove`");
	});

	/** The music gate reads the subcommand before the permissions do, and threw there first. */
	it("is refused by the command the music gate looks at too", async () => {
		expect(await runChecks(typed(music, ["nonsense"]), music, createMockClient())).toBe(
			"That command needs one of these after its name: `skip` or `system`.",
		);
	});
});

describe("a subcommand that needs its own permissions", () => {
	/** `/music` is open to everybody, so the permission belongs to the one subcommand rather than the command. */
	it("refuses somebody who cannot manage the server", async () => {
		const interaction = createMockInteraction({ subcommand: "system", overrides: memberWith(0n) });

		expect(await runChecks(interaction, music, createMockClient())).toContain("manage server");
	});

	it("leaves the command's other subcommands open", async () => {
		const interaction = createMockInteraction({ subcommand: "skip", overrides: memberWith(0n) });

		expect(await runChecks(interaction, music, createMockClient())).toBeNull();
	});
});

/** A member could once delete the server's lottery, pot and all, because only the dashboard checked. */
describe("the lottery", () => {
	it.each(["setup", "freeze", "delete"])("refuses %s to somebody who cannot manage the server", async (name) => {
		const interaction = createMockInteraction({ subcommand: name, overrides: memberWith(0n) });

		expect(await runChecks(interaction, lottery, createMockClient())).toContain("manage server");
	});

	it.each(["info", "enter"])("leaves %s open to every member", async (name) => {
		const interaction = createMockInteraction({ subcommand: name, overrides: memberWith(0n) });

		expect(await runChecks(interaction, lottery, createMockClient())).toBeNull();
	});
});

/** Selling a role hands it out, so Manage Server alone may not choose what the shop sells. */
describe("the shop's roles", () => {
	it("refuses shop-role to somebody who can manage the server but not its roles", async () => {
		const interaction = createMockInteraction({
			subcommand: "shop-role",
			overrides: memberWith(PermissionFlagsBits.ManageGuild),
		});

		expect(await runChecks(interaction, economy, createMockClient())).toContain("manage roles");
	});

	it("lets somebody with Manage Roles through", async () => {
		const interaction = createMockInteraction({
			subcommand: "shop-role",
			overrides: memberWith(PermissionFlagsBits.ManageRoles),
		});

		expect(await runChecks(interaction, economy, createMockClient())).toBeNull();
	});
});

/** The Add to queue button can be pressed by anybody, so it has to pass what `/play` itself would have to. */
describe("checkMusicControl", () => {
	const guildId = "300000000000000001";
	const plainMember = { roles: ["role-listener"], permissions: "0" };
	const manager = { roles: [], permissions: String(PermissionFlagsBits.ManageGuild) };

	const ask = (member: object, client = createMockClient()) =>
		checkMusicControl(client, { userId: USER_ID, guildId, member: member as never });

	it("lets a member through where music is on and open", async () => {
		await expect(ask(plainMember)).resolves.toBeNull();
	});

	it("refuses while the bot is paused", async () => {
		const client = createMockClient();
		client.paused = true;

		await expect(ask(plainMember, client)).resolves.toMatch(/paused/);
	});

	it("refuses a blacklisted account", async () => {
		findBlacklistEntry.mockResolvedValueOnce({ reason: "spam" });

		expect(refusalText((await ask(plainMember))!)).toMatch(/blocked/);
	});

	it("refuses when /play is switched off in the server", async () => {
		offInGuild.mockResolvedValueOnce(["play"]);

		await expect(ask(plainMember)).resolves.toMatch(/switched off/);
	});

	it("refuses when the music system is off, for a manager too", async () => {
		musicSettings.mockResolvedValue({ enabled: false, djRoleIds: [] });

		await expect(ask(manager)).resolves.toMatch(/music system is switched off/);
	});

	it("holds a member without a DJ role back, and lets a manager through", async () => {
		musicSettings.mockResolvedValue({ enabled: true, djRoleIds: ["role-dj"] });

		await expect(ask(plainMember)).resolves.toMatch(/DJ role/);
		await expect(ask(manager)).resolves.toBeNull();
		await expect(ask({ roles: ["role-dj"], permissions: "0" })).resolves.toBeNull();
	});
});

describe("checkContextMenu", () => {
	beforeEach(() => {
		findBlacklistEntry.mockResolvedValue(null);
		offGlobally.mockResolvedValue([]);
		offInGuild.mockResolvedValue([]);
	});

	const pressing = (member: bigint, bot: bigint) => ({
		user: { id: USER_ID },
		guildId: "400000000000000004",
		memberPermissions: new PermissionsBitField(member),
		appPermissions: new PermissionsBitField(bot),
	});
	const warn = { switchedBy: "warn", permissions: [PermissionFlagsBits.ModerateMembers] };
	const timeout = { ...warn, switchedBy: "mute", botPermissions: [PermissionFlagsBits.ModerateMembers] };

	/** A server can hand a right-click action to anybody in its own settings, so the permission is asked here too. */
	it("asks the person for the action's permissions, and the bot for its own", async () => {
		const client = createMockClient();
		const moderator = PermissionFlagsBits.ModerateMembers;

		await expect(checkContextMenu(client, pressing(0n, moderator), warn)).resolves.toMatch(
			/You need.*time out members/,
		);
		await expect(checkContextMenu(client, pressing(moderator, 0n), timeout)).resolves.toMatch(
			/I need.*time out members/,
		);
		await expect(checkContextMenu(client, pressing(moderator, moderator), timeout)).resolves.toBeNull();
	});

	/** Turning `/warn` off has to take the Warn action with it, or the switch only hides half of the feature. */
	it("is off wherever the command it belongs to is off", async () => {
		offInGuild.mockResolvedValue(["warn"]);

		const refusal = await checkContextMenu(createMockClient(), pressing(PermissionFlagsBits.ModerateMembers, 0n), warn);

		expect(refusal).toMatch(/switched off in this server/);
	});
});

describe("refusals in the reader's language", () => {
	beforeEach(() => {
		clearCooldowns();
		findBlacklistEntry.mockResolvedValue(null);
		offGlobally.mockResolvedValue([]);
		offInGuild.mockResolvedValue(["ping"]);
	});

	/** Discord already knows which language the reader uses, so a refusal in English to a German reader is a choice. */
	it("refuses a slash command in the reader's own language", async () => {
		const interaction = createMockInteraction({ overrides: { locale: "de" } as never });

		expect(await runChecks(interaction, plain, createMockClient())).toBe(
			"Dieser Befehl ist auf diesem Server ausgeschaltet. Jeder mit „Server verwalten“ kann ihn wieder einschalten.",
		);
	});

	/** The permission and the wait are filled into the sentence, so they have to be in its language too. */
	it("names the missing permission and the wait in the reader's language", async () => {
		const german = createMockInteraction({
			subcommand: "shop-role",
			overrides: { locale: "de", ...memberWith(PermissionFlagsBits.ManageGuild) } as never,
		});
		const command = { ...plain, cooldown: 90_000 };
		const french = createMockInteraction({ overrides: { locale: "fr" } as never });
		offInGuild.mockResolvedValue([]);
		await runChecks(french, command, createMockClient());

		expect(await runChecks(german, economy, createMockClient())).toBe(
			"Dir fehlen diese Berechtigungen: `Rollen verwalten`",
		);
		expect(await runChecks(french, command, createMockClient())).toMatch(/^Doucement.*1\sminute et 30\ssecondes/);
	});

	it("falls back to the server's language, then to English", async () => {
		const inGerman = createMockInteraction({ overrides: { guild: { preferredLocale: "de", id: "1" } } as never });
		const unknown = createMockInteraction({ overrides: { locale: "pt-BR" } as never });

		expect(await runChecks(inGerman, plain, createMockClient())).toMatch(/^Dieser Befehl/);
		expect(await runChecks(unknown, plain, createMockClient())).toMatch(/^That command is switched off/);
	});
});
