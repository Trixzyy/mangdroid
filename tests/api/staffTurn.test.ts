import { Collection, PermissionFlagsBits, type PermissionResolvable, PermissionsBitField } from "discord.js";
import { Hono } from "hono";
import { answerLikeTheApp, withSession } from "../helpers/apiHarness";
import { type ApiBindings } from "@api/context";
import { bans } from "@api/routes/bans";
import { cases } from "@api/routes/cases";
import { channelTools } from "@api/routes/channelTools";
import { guildAppeals } from "@api/routes/guildAppeals";
import { members } from "@api/routes/members";
import { raid } from "@api/routes/raid";
import { warnings } from "@api/routes/warnings";
import { wordFilter } from "@api/routes/wordFilter";
import { type TestifyClient } from "@core/client";
import { findAccess } from "@database/repositories/dashboardAccessRepository";
import { getStaffSettings } from "@database/repositories/staffRepository";
import { findSuspension } from "@database/repositories/staffRequestRepository";
import * as moderation from "@lib/moderation";
import { clearStaffCounts } from "@lib/staff";
import { DEFAULT_STAFF } from "@testify/shared";

/** What the staff commands refuse, the dashboard refuses too, or a suspended moderator would only change windows. */

jest.mock("@database/repositories/dashboardAccessRepository", () => ({
	findAccess: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));
jest.mock("@database/repositories/staffRepository", () => ({ getStaffSettings: jest.fn() }));
jest.mock("@database/repositories/staffRequestRepository", () => ({ findSuspension: jest.fn() }));
jest.mock("@database/repositories/moderationRepository", () => ({
	getWarnings: jest.fn(() => Promise.resolve(null)),
	editWarning: jest.fn(() => Promise.resolve(false)),
	removeWarning: jest.fn(() => Promise.resolve(false)),
	clearWarnings: jest.fn(() => Promise.resolve(false)),
}));
jest.mock("@lib/economy", () => ({
	readMemberDetail: jest.fn(() =>
		Promise.resolve({ userId: "100000000000000041", username: "kit", moderationProblem: null, warnings: [] }),
	),
}));
jest.mock("@lib/appeals", () => ({
	...jest.requireActual<object>("@lib/appeals"),
	decideOnAppeal: jest.fn(() => Promise.reject(new Error("acted"))),
}));
jest.mock("@lib/roles", () => ({
	...jest.requireActual<object>("@lib/roles"),
	grantProblem: jest.fn(() => null),
	setMemberRoles: jest.fn(() => Promise.reject(new Error("acted"))),
}));
jest.mock("@lib/moderation", () => {
	const acted = (): jest.Mock => jest.fn(() => Promise.reject(new Error("acted")));
	return {
		...jest.requireActual<object>("@lib/moderation"),
		moderationProblem: jest.fn(() => null),
		kickMember: acted(),
		banUser: acted(),
		unbanUser: acted(),
		revokeSoftban: acted(),
		timeoutMember: acted(),
		removeTimeout: acted(),
		issueWarning: acted(),
		actOnEach: jest.fn(() => Promise.resolve([])),
		textChannelOf: jest.fn(() => ({ name: "general" })),
		toolChannel: jest.fn(() => ({ canLock: true, canSlow: true })),
		setLocked: acted(),
		setSlowmode: acted(),
	};
});

const GUILD = "900000000000000001";
const OWNER = "100000000000000020";
const ACTOR = "100000000000000010";
const TARGET = "100000000000000041";
const OTHERS = ["100000000000000042", "100000000000000043", "100000000000000044"];
const ROLE = "300000000000000001";
const CHANNEL = "200000000000000001";
const WARNING = "8b8a5a0e-6a0f-4a57-9d3c-0d1f0f6a1c11";

const TOP = "300000000000000009";

/** Everything but Administrator, unless the test says what Discord gave and which roles they have. */
interface Reader {
	holds?: bigint[];
	roleIds?: string[];
}

const memberOf = (id: string, { holds, roleIds = [] }: Reader = {}): object => ({
	id,
	guild: { id: GUILD, ownerId: OWNER },
	displayName: "Kit",
	manageable: true,
	setNickname: jest.fn(() => Promise.reject(new Error("acted"))),
	user: { id, username: "kit", bot: false },
	permissions: {
		has: (flags: PermissionResolvable) =>
			holds === undefined
				? !new PermissionsBitField(flags).has(PermissionFlagsBits.Administrator, false)
				: new PermissionsBitField(holds).has(flags, false),
	},
	roles: { cache: new Collection(roleIds.map((role) => [role, { id: role }])), highest: { position: 5 } },
});

function app(off: string[] = [], reader: Reader = {}): Hono<ApiBindings> {
	const guild = {
		id: GUILD,
		name: "Test Server",
		ownerId: OWNER,
		roles: { cache: new Collection([[ROLE, { id: ROLE, name: "Regulars" }]]) },
		channels: { cache: new Collection() },
		members: {
			me: { permissions: { has: () => true } },
			cache: new Collection(),
			fetch: jest.fn((query: string | { user: string }) =>
				Promise.resolve(memberOf(typeof query === "string" ? query : query.user, reader)),
			),
		},
	};
	const client = {
		user: { id: "100000000000000030" },
		guilds: { cache: new Collection([[GUILD, guild]]) },
		featuresOff: new Set(off),
		isOwner: () => false,
		logger: { error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	withSession(instance, client, { userId: ACTOR, username: "mo" });
	instance.route("/guilds/:guildId/members", members);
	instance.route("/guilds/:guildId/bans", bans);
	instance.route("/guilds/:guildId/appeals", guildAppeals);
	instance.route("/guilds/:guildId/warnings", warnings);
	instance.route("/guilds/:guildId/channel-tools", channelTools);
	instance.route("/guilds/:guildId/cases", cases);
	instance.route("/guilds/:guildId/raid-protection", raid);
	instance.route("/guilds/:guildId/word-filter", wordFilter);
	answerLikeTheApp(instance);
	return instance;
}

const four = [TARGET, ...OTHERS];
const ACTIONS: [string, string, string, unknown?][] = [
	["kick", "POST", `members/${TARGET}/kick`, { reason: "spam", confirm: "kit" }],
	["ban", "POST", `members/${TARGET}/ban`, { reason: "spam", confirm: "kit", deleteDays: 0 }],
	["softban lifted", "DELETE", `members/${TARGET}/softban`],
	["timeout", "POST", `members/${TARGET}/timeout`, { reason: "spam", confirm: "kit", minutes: 10 }],
	["timeout lifted", "DELETE", `members/${TARGET}/timeout`],
	["nickname", "PATCH", `members/${TARGET}/nickname`, { nickname: "Kit" }],
	["roles", "PUT", `members/${TARGET}/roles`, { roleIds: [ROLE] }],
	["bulk roles", "POST", "members/bulk/roles", { userIds: four, roleId: ROLE, give: true }],
	["bulk timeout", "POST", "members/bulk/timeout", { userIds: four, confirm: "4", reason: "spam", minutes: 10 }],
	["bulk kick", "POST", "members/bulk/kick", { userIds: four, confirm: "4", reason: "spam" }],
	["bulk ban", "POST", "members/bulk/ban", { userIds: four, confirm: "4", reason: "spam", deleteDays: 0 }],
	["unban", "POST", `bans/${TARGET}/unban`, { reason: "sorry" }],
	["appeal decided", "POST", `appeals/${"6".repeat(24)}/decision`, { status: "refused", reason: "spam" }],
	["warn", "POST", "warnings", { userId: TARGET, reason: "spam" }],
	["warning edited", "PATCH", `warnings/${TARGET}/${WARNING}`, { reason: "spam" }],
	["warning removed", "DELETE", `warnings/${TARGET}/${WARNING}`],
	["warnings cleared", "DELETE", `warnings/${TARGET}`],
	["lock", "PATCH", `channel-tools/${CHANNEL}`, { locked: true }],
	["slowmode", "PATCH", `channel-tools/${CHANNEL}`, { slowmodeSeconds: 10 }],
];

async function act(instance: Hono<ApiBindings>, [, method, path, body]: (typeof ACTIONS)[number]) {
	const response = await instance.request(`/guilds/${GUILD}/${path}`, {
		method,
		headers: { "content-type": "application/json" },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
	const answer = (await response.json().catch(() => null)) as { error?: { code: string; message: string } } | null;
	return { status: response.status, code: answer?.error?.code, message: answer?.error?.message };
}

const named = (name: string): (typeof ACTIONS)[number] => ACTIONS.find(([one]) => one === name)!;

beforeEach(() => {
	jest.clearAllMocks();
	clearStaffCounts();
	jest.mocked(getStaffSettings).mockResolvedValue({ ...DEFAULT_STAFF, enabled: true });
	jest.mocked(findSuspension).mockResolvedValue(null);
});

describe("the staff rules on the dashboard", () => {
	it.each(ACTIONS)("refuses %s from somebody suspended", async (...action) => {
		jest.mocked(findSuspension).mockResolvedValue({ userId: ACTOR, username: "mo", reason: "", createdAt: new Date() });

		expect(await act(app(), action)).toMatchObject({ status: 403, code: "staff_suspended" });
	});

	it.each(ACTIONS)("lets %s through for somebody who is not", async (...action) => {
		expect((await act(app(), action)).code).not.toBe("staff_suspended");
	});

	it("counts each ban, and says so once the ten minutes' worth is spent", async () => {
		const instance = app();
		for (let taken = 0; taken < DEFAULT_STAFF.limits.ban; taken += 1) {
			expect((await act(instance, named("ban"))).code).toBe("internal");
		}

		expect(await act(instance, named("ban"))).toMatchObject({ status: 403, code: "staff_limit" });
		expect(moderation.banUser).toHaveBeenCalledTimes(DEFAULT_STAFF.limits.ban);
	});

	it("counts everybody in one go, and takes no turn when it would not fit", async () => {
		const instance = app();
		expect(await act(instance, named("bulk ban"))).toMatchObject({
			code: "staff_limit",
			message: "That is more than you may do in 10 minutes. You have 3 left.",
		});
		expect(moderation.actOnEach).not.toHaveBeenCalled();
		expect((await act(instance, named("bulk kick"))).status).toBe(200);
		expect(await act(instance, named("bulk kick"))).toMatchObject({ message: expect.stringContaining("1 left") });
	});

	it("costs nobody a turn when the confirmation is wrong", async () => {
		const instance = app();
		const wrong: (typeof ACTIONS)[number] = ["ban", "POST", `members/${TARGET}/ban`, { confirm: "no", deleteDays: 0 }];
		for (let tries = 0; tries < 5; tries += 1) expect((await act(instance, wrong)).status).toBe(400);
		expect((await act(instance, named("ban"))).code).toBe("internal");
	});

	it("asks nothing where the host switched anti-nuke off", async () => {
		jest.mocked(findSuspension).mockResolvedValue({ userId: ACTOR } as never);
		expect((await act(app(["anti-nuke"]), named("kick"))).code).toBe("internal");
	});
});

describe("staff levels on the dashboard", () => {
	const { ManageGuild, ModerateMembers } = PermissionFlagsBits;
	const withLevel = (level: "helper" | "admin"): void => {
		jest.mocked(getStaffSettings).mockResolvedValue({
			...DEFAULT_STAFF,
			enabled: true,
			levels: { ...DEFAULT_STAFF.levels, [level]: [TOP] },
		});
	};
	/** Set-up that has the bot punish people later. */
	const SETTINGS: [string, string, string, unknown?][] = [
		["warning punishments", "PUT", "warnings/punishments", {}],
		["raid protection", "PATCH", "raid-protection", {}],
		["the word filter", "PATCH", "word-filter", {}],
	];

	it.each([...ACTIONS, ...SETTINGS])(
		"opens %s to a level that covers it, without the permission",
		async (...action) => {
			withLevel("admin");

			expect((await act(app([], { holds: [ManageGuild], roleIds: [TOP] }), action)).code).not.toBe(
				"missing_permission",
			);
			expect((await act(app([], { holds: [ManageGuild] }), action)).code).toBe("missing_permission");
		},
	);

	it("stops a level at what the server lets it do", async () => {
		withLevel("helper");
		const helper = app([], { holds: [ManageGuild], roleIds: [TOP] });

		expect((await act(helper, named("warn"))).code).toBe("internal");
		expect((await act(helper, named("ban"))).code).toBe("missing_permission");
		expect((await act(helper, ["cases", "GET", "cases"])).code).not.toBe("missing_permission");
	});

	/** A helper given one screen could otherwise have the bot ban people for them. */
	it.each(SETTINGS)("keeps %s from a level without Manage Server, whatever screens it was given", async (...action) => {
		withLevel("admin");
		jest.mocked(findAccess).mockResolvedValue({ areas: ["warnings", "raid-protection", "word-filter"] } as never);

		expect((await act(app([], { holds: [], roleIds: [TOP] }), action)).code).toBe("missing_permission");
		expect((await act(app([], { holds: [ModerateMembers] }), action)).status).not.toBe(403);
		jest.mocked(findAccess).mockResolvedValue(null);
	});
});
