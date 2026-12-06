import {
	Collection,
	type Guild,
	type GuildMember,
	PermissionFlagsBits,
	PermissionsBitField,
	type Role,
} from "discord.js";
import { getAntiNukeSettings } from "@database/repositories/antiNukeRepository";
import { antiNukeAlert, observeCase, respond } from "@lib/antiNuke/antiNukeActions.util";
import { contain } from "@lib/antiNuke/contain.util";
import { type Observed, Watch } from "@lib/antiNuke/watchdog.util";
import { recordCase } from "@lib/moderation/caseActions.util";
import { DEFAULT_ANTI_NUKE } from "@testify/shared";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/antiNukeRepository", () => ({ getAntiNukeSettings: jest.fn() }));
jest.mock("@lib/moderation/caseActions.util", () => ({ recordCase: jest.fn(() => Promise.resolve(null)) }));

const GUILD = "900000000000000001";
const OWNER = "100000000000000099";
const ROGUE = "100000000000000005";
const BOT = "100000000000000001";
const ALERTS = "200000000000000001";
const MODS = "300000000000000002";
const CHAT = "300000000000000003";
const BOTROLE = "300000000000000004";

const getSettings = jest.mocked(getAntiNukeSettings);

function role(id: string, permissions: bigint[], options: { editable?: boolean; managed?: boolean } = {}): Role {
	const value = {
		id,
		name: id === MODS ? "Mods" : id,
		managed: options.managed ?? false,
		editable: options.editable ?? true,
		permissions: new PermissionsBitField(permissions),
		setPermissions: jest.fn(() => Promise.resolve()),
	};
	return value as unknown as Role;
}

interface Setup {
	bot?: boolean;
	manageable?: boolean;
	roles?: Role[];
	present?: boolean;
}

function scene(setup: Setup = {}) {
	const roles = new Collection<string, Role>(
		(setup.roles ?? [role(MODS, [PermissionFlagsBits.BanMembers]), role(CHAT, [])]).map((each) => [each.id, each]),
	);
	const held = () =>
		new PermissionsBitField([...roles.values()].reduce((all, each) => all | each.permissions.bitfield, 0n));
	const member = {
		id: ROGUE,
		user: { id: ROGUE, username: "rogue", bot: setup.bot ?? false },
		manageable: setup.manageable ?? true,
		kickable: true,
		moderatable: true,
		roles: {
			cache: roles,
			remove: jest.fn((ids: string[]) => {
				for (const id of ids) roles.delete(id);
				return Promise.resolve();
			}),
		},
		get permissions() {
			return held();
		},
		kick: jest.fn(() => Promise.resolve()),
		timeout: jest.fn(() => Promise.resolve()),
	};
	const send = jest.fn(() => Promise.resolve());
	const ownerSend = jest.fn(() => Promise.resolve());
	const client = createMockClient({
		user: { id: BOT },
		users: { fetch: jest.fn(() => Promise.resolve({ username: "rogue" })) },
	} as never);
	const guild = {
		id: GUILD,
		ownerId: OWNER,
		client,
		roles: { cache: new Collection(roles) },
		members: {
			fetch: jest.fn(() => (setup.present === false ? Promise.reject(new Error("unknown")) : Promise.resolve(member))),
		},
		channels: { fetch: jest.fn(() => Promise.resolve({ isSendable: () => true, send })) },
		fetchOwner: jest.fn(() => Promise.resolve({ user: { bot: false }, send: ownerSend })),
	} as unknown as Guild;
	Object.assign(member, { guild });
	return { client, guild, member: member as unknown as GuildMember & typeof member, send, ownerSend };
}

const ban: Observed = { executorId: ROGUE, kind: "removals", detail: "banned a member" };

beforeEach(() => {
	getSettings.mockResolvedValue({ ...DEFAULT_ANTI_NUKE, alertChannelId: ALERTS });
});

describe("contain", () => {
	it("takes away only the roles that let them do it, and records a case", async () => {
		const { guild, member } = scene();
		const result = await contain(guild, ban, DEFAULT_ANTI_NUKE);

		expect(member.roles.remove).toHaveBeenCalledWith([MODS], expect.stringContaining("Anti-nuke"));
		expect(member.timeout).not.toHaveBeenCalled();
		expect(result.done).toEqual(["Removed 1 role that could do it again."]);
		expect(recordCase).toHaveBeenCalledWith(
			guild,
			expect.objectContaining({
				action: "contain",
				source: "anti-nuke",
				moderator: expect.objectContaining({ id: BOT }),
			}),
		);
	});

	it("times them out on Strict", async () => {
		const { guild, member } = scene();
		await contain(guild, ban, { ...DEFAULT_ANTI_NUKE, tier: "strict" });
		expect(member.timeout).toHaveBeenCalledWith(28 * 24 * 60 * 60 * 1000, expect.any(String));
	});

	/** A bot keeps its permissions through its own managed role, which cannot be taken off, so it has to go. */
	it("removes a bot that still holds danger through its own role", async () => {
		const { guild, member } = scene({
			bot: true,
			roles: [role(BOTROLE, [PermissionFlagsBits.Administrator], { editable: false, managed: true })],
		});
		const result = await contain(guild, ban, DEFAULT_ANTI_NUKE);
		expect(member.kick).toHaveBeenCalled();
		expect(result.done).toContain("Removed the bot from the server.");
	});

	it("says so rather than acting on somebody above the bot, or gone", async () => {
		const above = scene({ manageable: false });
		expect((await contain(above.guild, ban, DEFAULT_ANTI_NUKE)).problems[0]).toMatch(/at or above mine/);
		expect(above.member.roles.remove).not.toHaveBeenCalled();

		const gone = scene({ present: false });
		expect((await contain(gone.guild, ban, DEFAULT_ANTI_NUKE)).problems).toEqual(["They are no longer in the server."]);
		expect(recordCase).not.toHaveBeenCalled();
	});

	it("takes a dangerous permission back off the role it was given to", async () => {
		const chat = role(CHAT, [PermissionFlagsBits.Administrator, PermissionFlagsBits.SendMessages]);
		const { guild } = scene({ roles: [chat] });
		await contain(
			guild,
			{ ...ban, kind: "instant", grant: { roleId: CHAT, permissions: ["Administrator"] } },
			DEFAULT_ANTI_NUKE,
		);
		const [given] = jest.mocked(chat.setPermissions).mock.calls[0] as unknown as [PermissionsBitField];
		expect(given.has(PermissionFlagsBits.Administrator)).toBe(false);
		expect(given.has(PermissionFlagsBits.SendMessages)).toBe(true);
	});
});

describe("respond", () => {
	/** A simulated nuke through the audit log: nothing happens until the line, then one containment and one alert. */
	it("contains a burst of bans at the threshold and tells the channel and the owner", async () => {
		const { client, guild, member, send, ownerSend } = scene();
		const watch = new Watch();
		for (let second = 0; second < 4; second++) await respond(client, guild, ban, second, watch);
		expect(member.roles.remove).not.toHaveBeenCalled();

		await respond(client, guild, ban, 4, watch);
		expect(member.roles.remove).toHaveBeenCalledTimes(1);
		expect(send).toHaveBeenCalledWith(expect.objectContaining({ allowedMentions: { parse: [] } }));
		expect(ownerSend).toHaveBeenCalledTimes(1);

		await respond(client, guild, ban, 5, watch);
		expect(send).toHaveBeenCalledTimes(1);
	});

	it("never punishes the owner, the trusted or the bot itself, and still tells", async () => {
		const owner = scene();
		const instant: Observed = { executorId: OWNER, kind: "instant", detail: "added a bot" };
		await respond(owner.client, owner.guild, instant, 0, new Watch());
		expect(owner.guild.members.fetch).not.toHaveBeenCalled();
		expect(owner.send).toHaveBeenCalled();

		getSettings.mockResolvedValue({ ...DEFAULT_ANTI_NUKE, trustedRoleIds: [MODS] });
		const trusted = scene();
		await respond(trusted.client, trusted.guild, { ...instant, executorId: ROGUE }, 0, new Watch());
		expect(trusted.member.roles.remove).not.toHaveBeenCalled();
		expect(trusted.ownerSend).toHaveBeenCalled();

		const itself = scene();
		await respond(itself.client, itself.guild, { ...instant, executorId: BOT }, 0, new Watch());
		expect(getSettings).toHaveBeenCalledTimes(2);
	});

	it("does nothing while switched off, and only reports when the tier says so", async () => {
		getSettings.mockResolvedValue({ ...DEFAULT_ANTI_NUKE, enabled: false });
		const off = scene();
		await respond(off.client, off.guild, { ...ban, kind: "instant" }, 0, new Watch());
		expect(off.ownerSend).not.toHaveBeenCalled();

		getSettings.mockResolvedValue({ ...DEFAULT_ANTI_NUKE, tier: "relaxed" } as never);
		const relaxed = scene();
		await respond(relaxed.client, relaxed.guild, { ...ban, kind: "instant" }, 0, new Watch());
		expect(relaxed.member.roles.remove).not.toHaveBeenCalled();
		expect(relaxed.ownerSend).toHaveBeenCalled();
	});
});

describe("observeCase", () => {
	it("counts a ban made through the bot against whoever asked, and nothing else", () => {
		const { client, guild } = scene();
		const user = { id: "100000000000000002", username: "kit" };
		observeCase(client, guild, { action: "warn", user, moderator: { id: ROGUE, name: "rogue" }, reason: "x" });
		observeCase(client, guild, { action: "ban", user, moderator: { id: BOT, name: "bot" }, reason: "x" });
		observeCase(client, guild, {
			action: "ban",
			user,
			moderator: { id: ROGUE, name: "rogue" },
			reason: "x",
			source: "discord",
		});
		expect(getSettings).not.toHaveBeenCalled();

		observeCase(client, guild, { action: "ban", user, moderator: { id: ROGUE, name: "rogue" }, reason: "x" });
		expect(getSettings).toHaveBeenCalledWith(GUILD);
	});
});

describe("antiNukeAlert", () => {
	it("pings nobody and says why it left somebody alone", () => {
		const alert = antiNukeAlert(ban, "rogue", 5, "owner", null);
		expect(alert.allowedMentions).toEqual({ parse: [] });
		expect(JSON.stringify(alert.embeds)).toContain("They own the server");
		expect(JSON.stringify(antiNukeAlert(ban, "rogue", 5, "anyone", null).embeds)).toContain("without acting");
	});
});
