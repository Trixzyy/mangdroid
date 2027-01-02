import { type Guild, type GuildMember, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { type Command } from "@core/command";
import { UserFacingError } from "@core/errors";
import { getStaffSettings } from "@database/repositories/staffRepository";
import {
	countStrikes,
	createStaffRequest,
	dropStaffRequest,
	findSuspension,
	type StaffRequest,
	suspendStaff,
} from "@database/repositories/staffRequestRepository";
import {
	countStrike,
	judgeStaffAction,
	limitFor,
	mayApprove,
	replayArgs,
	runApprovedRequest,
} from "@lib/staff/staffLimits.util";
import { DEFAULT_STAFF, type StaffSettings } from "@testify/shared";
import { createMockClient, createMockInteraction, mockCollection } from "@tests/helpers/mocks";

jest.mock("@database/repositories/staffRepository", () => ({ getStaffSettings: jest.fn() }));
jest.mock("@database/repositories/staffRequestRepository", () => ({
	countStrikes: jest.fn(() => Promise.resolve(0)),
	createStaffRequest: jest.fn((input: object) =>
		Promise.resolve({ ...input, id: "64b000000000000000000001", status: "pending", createdAt: new Date() }),
	),
	dropStaffRequest: jest.fn(() => Promise.resolve()),
	findSuspension: jest.fn(() => Promise.resolve(null)),
	setRequestMessage: jest.fn(() => Promise.resolve()),
	suspendStaff: jest.fn(() => Promise.resolve(true)),
}));

const GUILD = "900000000000000001";
const OWNER = "100000000000000009";
const CHANNEL = "200000000000000001";
const HELPERS = "300000000000000001";
const SENIORS = "300000000000000003";
const TARGET = { id: "100000000000000002", username: "kit" };

const stored = {
	enabled: true,
	levels: { helper: [HELPERS], moderator: [], senior: [SENIORS], admin: [] },
	actions: { ...DEFAULT_STAFF.actions, ban: "helper" as const },
	limits: { ...DEFAULT_STAFF.limits, ban: 2 },
	requestChannelId: CHANNEL,
};
const settings: StaffSettings = { ...stored };

const send = jest.fn(() => Promise.resolve({ id: "500000000000000001" }));
const channel = { id: CHANNEL, isSendable: () => true, send };

function guildWith(members: GuildMember[] = []): Guild {
	return {
		id: GUILD,
		name: "Test Server",
		ownerId: OWNER,
		channels: { cache: mockCollection([[CHANNEL, channel]]) },
		members: {
			fetch: jest.fn((id: string) => {
				const found = members.find((member) => member.id === id);
				return found ? Promise.resolve(found) : Promise.reject(new Error("Unknown Member"));
			}),
		},
		fetchOwner: jest.fn(() => Promise.resolve({ send: jest.fn(() => Promise.resolve()) })),
	} as unknown as Guild;
}

function member(id: string, roleIds: string[], permissions: bigint[] = []): GuildMember {
	return {
		id,
		user: { id, username: `user${id.slice(-1)}` },
		guild: { ownerId: OWNER },
		permissions: new PermissionsBitField(permissions),
		roles: { cache: mockCollection(roleIds.map((roleId) => [roleId, { id: roleId }])) },
	} as unknown as GuildMember;
}

const ban: Command = {
	name: "ban",
	description: "Bans a member.",
	category: "moderation",
	options: [
		{ name: "user", description: "Who.", type: "user", required: true },
		{ name: "reason", description: "Why.", type: "string" },
	],
	run: jest.fn(),
};

const banRun = (): ReturnType<typeof createMockInteraction> =>
	createMockInteraction({ options: { user: TARGET as never, reason: "spam" } });

beforeEach(() => {
	jest.mocked(getStaffSettings).mockResolvedValue(stored);
});

describe("counting staff actions", () => {
	/** The brief's rate limit: past it the next ban waits for a second moderator rather than running. */
	it("lets a helper ban up to the limit, then turns the next one into a request with its own arguments", async () => {
		const helper = member("100000000000000003", [HELPERS]);
		const judge = (): ReturnType<typeof judgeStaffAction> =>
			judgeStaffAction({
				client: createMockClient(),
				input: banRun(),
				command: ban,
				subcommand: null,
				guild: guildWith(),
				member: helper,
			});

		expect(await judge()).toEqual({ kind: "ok" });
		expect(await judge()).toEqual({ kind: "ok" });
		expect(await judge()).toEqual({ kind: "asked", channelId: CHANNEL });

		expect(createStaffRequest).toHaveBeenCalledWith(
			expect.objectContaining({
				requesterId: helper.id,
				level: "helper",
				action: "ban",
				args: { user: TARGET.id, reason: "spam" },
				summary: expect.stringContaining("/ban") as string,
			}),
		);
		expect(send).toHaveBeenCalledWith(expect.objectContaining({ allowedMentions: { parse: [] } }));
	});

	/** Each press of a set-up panel runs the command again, so a few changes would spend somebody's timeouts. */
	it("takes no turn for set-up commands, and still refuses somebody suspended", async () => {
		const run = (): ReturnType<typeof judgeStaffAction> =>
			judgeStaffAction({
				client: createMockClient(),
				input: null,
				command: { name: "word-filter" } as Command,
				subcommand: null,
				guild: guildWith(),
				member: member("100000000000000031", [HELPERS]),
			});

		for (let taken = 0; taken <= stored.limits.timeout; taken += 1) expect(await run()).toEqual({ kind: "ok" });
		jest.mocked(findSuspension).mockResolvedValueOnce({ userId: "100000000000000031" } as never);
		expect(await run()).toEqual({ kind: "suspended" });
	});

	it("never counts the owner, counts an administrator against twice the limit, and counts nothing at 0", async () => {
		const run = (who: GuildMember): ReturnType<typeof judgeStaffAction> =>
			judgeStaffAction({
				client: createMockClient(),
				input: banRun(),
				command: ban,
				subcommand: null,
				guild: guildWith(),
				member: who,
			});

		const owner = member(OWNER, []);
		for (let i = 0; i < 5; i += 1) expect(await run(owner)).toEqual({ kind: "ok" });

		const admin = member("100000000000000004", [], [PermissionFlagsBits.Administrator]);
		for (let i = 0; i < 4; i += 1) expect(await run(admin)).toEqual({ kind: "ok" });
		expect((await run(admin)).kind).toBe("asked");

		jest.mocked(getStaffSettings).mockResolvedValue({ ...stored, limits: { ...stored.limits, ban: 0 } });
		const helper = member("100000000000000005", [HELPERS]);
		for (let i = 0; i < 5; i += 1) expect(await run(helper)).toEqual({ kind: "ok" });

		expect(limitFor(settings, "ban", true)).toBe(4);
	});

	it("refuses a suspended member, waits without a request channel, and leaves everybody alone while staff levels are off", async () => {
		const helper = member("100000000000000006", [HELPERS]);
		const run = (input: ReturnType<typeof banRun> | null = banRun()): ReturnType<typeof judgeStaffAction> =>
			judgeStaffAction({
				client: createMockClient(),
				input,
				command: ban,
				subcommand: null,
				guild: guildWith(),
				member: helper,
			});

		jest.mocked(findSuspension).mockResolvedValueOnce({
			userId: helper.id,
			username: "user6",
			reason: "",
			createdAt: new Date(),
		});
		expect(await run()).toEqual({ kind: "suspended" });

		await run();
		await run();
		// A right-click action has nothing to run again, so past the limit it is only refused.
		expect(await run(null)).toEqual({ kind: "wait" });

		jest.mocked(getStaffSettings).mockResolvedValue({ ...stored, requestChannelId: null });
		expect(await run()).toEqual({ kind: "wait" });

		jest.mocked(getStaffSettings).mockResolvedValue({ ...stored, enabled: false });
		expect(await run()).toEqual({ kind: "ok" });
	});

	it("drops the request and waits when the post cannot be made", async () => {
		send.mockRejectedValueOnce(new Error("Missing Access"));
		jest.mocked(getStaffSettings).mockResolvedValue({ ...stored, limits: { ...stored.limits, ban: 1 } });
		const helper = member("100000000000000007", [HELPERS]);
		const run = (): ReturnType<typeof judgeStaffAction> =>
			judgeStaffAction({
				client: createMockClient(),
				input: banRun(),
				command: ban,
				subcommand: null,
				guild: guildWith(),
				member: helper,
			});

		await run();
		expect(await run()).toEqual({ kind: "wait" });
		expect(dropStaffRequest).toHaveBeenCalledWith("64b000000000000000000001");
	});

	it("keeps ids and plain values for the run from the request, and leaves out an option it cannot read", () => {
		const input = banRun();
		jest.mocked(input.options.getString).mockImplementationOnce(() => {
			throw new Error("unreadable");
		});
		expect(replayArgs(input, ban, null)).toEqual({ user: TARGET.id });
	});
});

describe("who may decide a request", () => {
	const request = { requesterId: "100000000000000003", level: "senior" as const, action: "ban" as const };

	it("is somebody else, at the requester's level or above, or an administrator or the owner", () => {
		const verdicts = {
			themselves: mayApprove(member(request.requesterId, [SENIORS]), request, settings),
			helper: mayApprove(member("100000000000000011", [HELPERS]), request, settings),
			senior: mayApprove(member("100000000000000012", [SENIORS]), request, settings),
			administrator: mayApprove(
				member("100000000000000013", [], [PermissionFlagsBits.Administrator]),
				request,
				settings,
			),
			owner: mayApprove(member(OWNER, []), request, settings),
			discordBanNoLevel: mayApprove(
				member("100000000000000014", [], [PermissionFlagsBits.BanMembers]),
				request,
				settings,
			),
			discordBanForNoLevel: mayApprove(
				member("100000000000000014", [], [PermissionFlagsBits.BanMembers]),
				{ ...request, level: null },
				settings,
			),
		};
		expect(verdicts).toEqual({
			themselves: false,
			helper: false,
			senior: true,
			administrator: true,
			owner: true,
			discordBanNoLevel: false,
			discordBanForNoLevel: true,
		});
	});
});

describe("running an approved request", () => {
	const requester = member("100000000000000003", [HELPERS]);
	const request: StaffRequest = {
		id: "64b000000000000000000001",
		guildId: GUILD,
		requesterId: requester.id,
		requesterName: "user3",
		level: "helper",
		action: "ban",
		command: "ban",
		subcommand: null,
		args: { user: TARGET.id, reason: "spam" },
		summary: "/ban",
		status: "approved",
		decidedBy: null,
		decidedByName: null,
		channelId: CHANNEL,
		messageId: null,
		expiresAt: new Date(),
		createdAt: new Date(),
	};

	function clientWith(command: Command): ReturnType<typeof createMockClient> {
		return createMockClient({
			commands: mockCollection([[command.name, command]]),
			users: { cache: mockCollection([[TARGET.id, TARGET]]), fetch: jest.fn(() => Promise.resolve(TARGET)) } as never,
		});
	}

	it("runs the command as the requester and keeps what it answered", async () => {
		const command: Command = {
			...ban,
			run: jest.fn(async (input) => {
				await input.reply({ content: `Banned ${input.options.getUser("user", true).username}` });
			}),
		};
		const guild = guildWith([requester]);
		Object.assign(guild.members, { cache: mockCollection([[requester.id, requester]]) });

		expect(await runApprovedRequest(clientWith(command), guild, request)).toEqual({ ok: true, lines: ["Banned kit"] });
	});

	it("says why when the requester left, can no longer take it, or the command refused", async () => {
		const refusing: Command = {
			...ban,
			run: jest.fn(() => Promise.reject(new UserFacingError("They outrank you."))),
		};
		expect((await runApprovedRequest(clientWith(refusing), guildWith([]), request)).lines).toEqual([
			"They have left the server.",
		]);

		const demoted = member(requester.id, []);
		expect((await runApprovedRequest(clientWith(refusing), guildWith([demoted]), request)).lines).toEqual([
			"They can no longer take this action.",
		]);

		const guild = guildWith([requester]);
		Object.assign(guild.members, { cache: mockCollection([[requester.id, requester]]) });
		expect(await runApprovedRequest(clientWith(refusing), guild, request)).toEqual({
			ok: false,
			lines: ["They outrank you."],
		});
	});

	/** Three refusals in an hour is what the note calls repeated requests, and the person loses the commands. */
	it("suspends the requester on the third refusal or expiry in the hour, and not before", async () => {
		jest.mocked(countStrikes).mockResolvedValueOnce(2);
		expect(await countStrike(createMockClient(), guildWith(), request)).toBe(false);
		expect(suspendStaff).not.toHaveBeenCalled();

		jest.mocked(countStrikes).mockResolvedValueOnce(3);
		expect(await countStrike(createMockClient(), guildWith(), request)).toBe(true);
		expect(suspendStaff).toHaveBeenCalledWith(
			GUILD,
			requester.id,
			"user3",
			expect.stringContaining("3 of their requests"),
		);
		expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ allowedMentions: { parse: [] } }));
	});
});
