import {
	Collection,
	type Guild,
	type GuildMember,
	PermissionFlagsBits,
	PermissionsBitField,
	type Role,
} from "discord.js";
import {
	addIncidentItems,
	createIncident,
	pauseSnapshot,
	setIncidentStatus,
} from "@database/repositories/antiNukeIncidentRepository";
import { getAntiNukeSettings } from "@database/repositories/antiNukeRepository";
import { antiNukeAlert, observeCase, respond, standDown, undoneMessage } from "@lib/antiNuke/antiNukeActions.util";
import { contain } from "@lib/antiNuke/contain.util";
import { undoIncident } from "@lib/antiNuke/undo.util";
import { type Observed, Watch } from "@lib/antiNuke/watchdog.util";
import { recordCase } from "@lib/moderation/caseActions.util";
import { DEFAULT_ANTI_NUKE } from "@testify/shared";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/antiNukeRepository", () => ({ getAntiNukeSettings: jest.fn() }));
jest.mock("@database/repositories/antiNukeIncidentRepository", () => ({
	createIncident: jest.fn(() => Promise.resolve({ id: "a".repeat(24) })),
	addIncidentItems: jest.fn(() => Promise.resolve()),
	pauseSnapshot: jest.fn(() => Promise.resolve()),
	setIncidentStatus: jest.fn(() => Promise.resolve()),
}));
jest.mock("@lib/antiNuke/undo.util", () => ({
	undoIncident: jest.fn(() => Promise.resolve({ kind: "done", lines: ["Unbanned 5 members."] })),
}));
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
		name: "Mango_Central",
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

const ban: Observed = {
	executorId: ROGUE,
	kind: "removals",
	detail: "banned a member",
	item: { type: "ban", targetId: "100000000000000077", name: "victim", data: null },
};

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

	/** One owner can have several servers, and a direct message carries nothing else that says which. */
	it("names the server to the owner, and not in the server's own channel", async () => {
		const { client, guild, send, ownerSend } = scene();
		await respond(client, guild, { ...ban, kind: "instant" }, 0, new Watch());
		expect(ownerSend).toHaveBeenCalledWith(
			expect.objectContaining({ content: "Anti-nuke in **Mango\\_Central**", allowedMentions: { parse: [] } }),
		);
		expect(send).toHaveBeenCalledWith(expect.not.objectContaining({ content: expect.anything() }));
	});

	it("logs an owner who could not be messaged", async () => {
		const { client, guild, ownerSend } = scene();
		const warn = jest.spyOn(client.logger, "warn");
		ownerSend.mockRejectedValueOnce(new Error("closed"));
		await respond(client, guild, { ...ban, kind: "instant" }, 0, new Watch());
		expect(warn).toHaveBeenCalledWith(
			expect.objectContaining({ guildId: GUILD }),
			"[ANTI_NUKE] Could not deliver an alert",
		);
	});

	it("names what was hit", async () => {
		const { client, guild, ownerSend } = scene();
		await respond(client, guild, { ...ban, kind: "instant" }, 0, new Watch());
		expect(JSON.stringify(ownerSend.mock.calls[0])).toContain("**Banned:** victim");
	});

	it("never punishes the owner, the trusted or the bot itself, and still tells", async () => {
		const owner = scene();
		const instant: Observed = { ...ban, executorId: OWNER, kind: "instant", detail: "added a bot" };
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

describe("incidents", () => {
	const INCIDENT = "a".repeat(24);

	/** Undo can only put back what was written down, so the actions before the trip go in and so do the ones after. */
	it("writes the burst down at the trip, adds what follows, and pauses the snapshot", async () => {
		const { client, guild, send } = scene();
		const watch = new Watch();
		for (let second = 0; second < 5; second++) await respond(client, guild, ban, second, watch);

		expect(createIncident).toHaveBeenCalledTimes(1);
		expect(createIncident).toHaveBeenCalledWith(
			GUILD,
			expect.objectContaining({ status: "containing", executorId: ROGUE, items: expect.any(Array) }),
		);
		const [, created] = jest.mocked(createIncident).mock.calls[0] as unknown as [string, { items: unknown[] }];
		expect(created.items).toHaveLength(5);
		expect(setIncidentStatus).toHaveBeenCalledWith(INCIDENT, "contained");
		expect(pauseSnapshot).toHaveBeenCalledWith(GUILD, new Date(4 + 2 * 60 * 60 * 1000));
		expect(JSON.stringify(send.mock.calls[0])).toContain(`antiundo:plan:${GUILD}:${INCIDENT}`);

		await respond(client, guild, ban, 6, watch);
		expect(addIncidentItems).toHaveBeenCalledWith(INCIDENT, [expect.objectContaining({ type: "ban" })]);
		expect(createIncident).toHaveBeenCalledTimes(1);
	});

	it("still contains and alerts, without a button, when the record cannot be written", async () => {
		jest.mocked(createIncident).mockRejectedValueOnce(new Error("database down"));
		const { client, guild, member, send } = scene();
		await respond(client, guild, { ...ban, kind: "instant" }, 0, new Watch());
		expect(member.roles.remove).toHaveBeenCalled();
		expect(JSON.stringify(send.mock.calls[0])).not.toContain("antiundo");
	});

	it("undoes on its own after the delay only when the server switched that on", async () => {
		jest.useFakeTimers();
		try {
			const off = scene();
			await respond(off.client, off.guild, { ...ban, kind: "instant" }, 0, new Watch());
			jest.advanceTimersByTime(60_000);
			expect(undoIncident).not.toHaveBeenCalled();

			getSettings.mockResolvedValue({ ...DEFAULT_ANTI_NUKE, alertChannelId: ALERTS, autoUndo: true });
			const on = scene();
			await respond(on.client, on.guild, { ...ban, executorId: "100000000000000006", kind: "instant" }, 0, new Watch());
			jest.advanceTimersByTime(29_000);
			expect(undoIncident).not.toHaveBeenCalled();
			jest.advanceTimersByTime(1_000);
			expect(undoIncident).toHaveBeenCalledWith(on.client, on.guild, INCIDENT, expect.objectContaining({ id: BOT }));
		} finally {
			jest.useRealTimers();
		}
	});

	it("says what an undo did, pinging nobody", () => {
		const message = undoneMessage(["Unbanned 5 members."], "by kit");
		expect(message.allowedMentions).toEqual({ parse: [] });
		expect(JSON.stringify(message.embeds)).toContain("Unbanned 5 members.");
	});
});

describe("the alarm", () => {
	it("tells the server when everybody together raises it, with a way to stand it down", async () => {
		const { client, guild, send } = scene();
		const watch = new Watch();
		for (let n = 0; n < 5; n++) {
			await respond(
				client,
				guild,
				{ ...ban, executorId: `10000000000000010${String(n)}`, kind: "deletes", detail: "deleted a channel" },
				n,
				watch,
			);
		}

		const alarm = send.mock.calls.find((call) => JSON.stringify(call).includes("server-wide alarm"));
		expect(JSON.stringify(alarm)).toContain(`antiundo:calm:${GUILD}`);
		expect(pauseSnapshot).toHaveBeenCalled();
	});

	/** The owner deleting their own channels must not leave the next member's single deletion contained on sight. */
	it("leaves the owner's actions out of the alarm, and words a trip the alarm alone caused", async () => {
		const { client, guild, send } = scene();
		const watch = new Watch();
		const deleted = { ...ban, kind: "deletes" as const, detail: "deleted a channel" };
		for (let n = 0; n < 6; n++) await respond(client, guild, { ...deleted, executorId: OWNER }, n, watch);
		expect(watch.alarmUntil(GUILD, 6)).toBeNull();

		for (let n = 0; n < 5; n++) {
			await respond(client, guild, { ...deleted, executorId: `10000000000000010${String(n)}` }, 10 + n, watch);
		}
		send.mockClear();
		await respond(client, guild, { ...deleted, executorId: ROGUE }, 20, watch);
		expect(JSON.stringify(send.mock.calls[0])).toContain("while the server-wide alarm was up");
	});

	it("stands down only a raised alarm, and says who did", async () => {
		const { client, guild, send } = scene();
		expect(await standDown(client, guild, "kit")).toBe(false);
		expect(send).not.toHaveBeenCalled();

		const strict = { ...DEFAULT_ANTI_NUKE, alertChannelId: ALERTS, tier: "strict" as const };
		getSettings.mockResolvedValue(strict);
		await respond(client, guild, { ...ban, executorId: "100000000000000301", kind: "instant" }, Date.now());
		await respond(client, guild, { ...ban, executorId: "100000000000000302", kind: "instant" }, Date.now());
		send.mockClear();

		expect(await standDown(client, guild, "kit")).toBe(true);
		expect(JSON.stringify(send.mock.calls[0])).toContain("kit stood the server-wide alarm down");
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
	/** Whoever is attacking picks their own name, and staff act on this alert in a hurry. */
	it("shows a name spelling a link as text", () => {
		const alert = antiNukeAlert(ban, "[Appeal here](https://phish.example)", 5, "anyone", null);

		expect(JSON.stringify(alert.embeds)).toContain("\\\\[Appeal here]");
	});

	it("lists each target once, cuts a long list short and falls back to an ID", () => {
		const channel = (n: number) => ({ type: "channel" as const, targetId: String(n), name: `room-${String(n)}` });
		const items = [...[1, 1, 2, 3, 4, 5, 6, 7].map(channel), { type: "bot" as const, targetId: "42", name: null }];
		const shown = JSON.stringify(antiNukeAlert(ban, "rogue", 5, "anyone", null, null, "", false, items).embeds);
		expect(shown).toContain("room-1, room-2, room-3, room-4, room-5 and 2 more");
		expect(shown).toContain("**Bot added:** 42");
		expect(JSON.stringify(antiNukeAlert(ban, "rogue", 5, "anyone", null).embeds)).not.toContain("What was hit");
	});

	it("pings nobody and says why it left somebody alone", () => {
		const alert = antiNukeAlert(ban, "rogue", 5, "owner", null);
		expect(alert.allowedMentions).toEqual({ parse: [] });
		expect(JSON.stringify(alert.embeds)).toContain("They own the server");
		expect(JSON.stringify(antiNukeAlert(ban, "rogue", 5, "anyone", null).embeds)).toContain("without acting");
		expect(JSON.stringify(antiNukeAlert(ban, "rogue", 1, "anyone", null).embeds)).toContain("banned a member once in");
	});
});
