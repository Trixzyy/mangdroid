import { ChannelType, Collection, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { Hono } from "hono";
import { answerLikeTheApp, withSession } from "../helpers/apiHarness";
import { type ApiBindings } from "@api/context";
import { levelling } from "@api/routes/levelling";
import { type TestifyClient } from "@core/client";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { getLevelSettings, saveLevelSettings } from "@database/repositories/levelRepository";
import { type IgnoredChannels, type LevelConfigResponse } from "@testify/shared";
import { BOT_ABOVE_ROLES, grantableRoles } from "@tests/helpers/mocks";

jest.mock("@database/repositories/levelRepository", () => ({
	deleteLevelSettings: jest.fn(() => Promise.resolve(true)),
	getLevelSettings: jest.fn(() => Promise.resolve(null)),
	saveLevelSettings: jest.fn(() => Promise.resolve({})),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));

const GUILD = "900000000000000001";
const OWNER = "100000000000000001";
const ROLE = "300000000000000001";
const OTHER_ROLE = "300000000000000002";
const CHANNEL = "400000000000000001";
const CATEGORY = "400000000000000002";
const HIDDEN = "400000000000000003";
const GONE = "400000000000000004";

const visible = (seen: boolean) => ({
	permissionsFor: () => new PermissionsBitField(seen ? PermissionFlagsBits.ViewChannel : 0n),
});

const stored = jest.mocked(getLevelSettings);
const saved = jest.mocked(saveLevelSettings);
const audited = jest.mocked(recordAudit);

/** A bot owner sees every channel, so a test about hidden ones reads as a server manager instead. */
let readsAsOwner = true;
const manager = { id: OWNER, permissions: new PermissionsBitField(PermissionFlagsBits.ManageGuild) };

function app(): Hono<ApiBindings> {
	const guild = {
		id: GUILD,
		name: "Test Server",
		roles: { cache: grantableRoles() },
		channels: {
			cache: new Map([
				[
					CATEGORY,
					{ id: CATEGORY, name: "Tickets", type: ChannelType.GuildCategory, parentId: null, ...visible(true) },
				],
				[CHANNEL, { id: CHANNEL, name: "ticket-a", type: ChannelType.GuildText, parentId: CATEGORY, ...visible(true) }],
				[HIDDEN, { id: HIDDEN, name: "admins", type: ChannelType.GuildText, parentId: null, ...visible(false) }],
			]),
		},
		members: { me: BOT_ABOVE_ROLES, cache: new Map([[OWNER, manager]]), fetch: () => Promise.resolve(manager) },
	};
	const client = {
		guilds: { cache: new Collection<string, unknown>([[GUILD, guild]]) },
		isOwner: () => readsAsOwner,
		logger: { error: jest.fn() },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	withSession(instance, client, { userId: OWNER, username: "someone" });
	instance.route("/guilds/:guildId/levelling", levelling);
	answerLikeTheApp(instance);

	return instance;
}

async function send(method: string, path: string, body?: unknown): Promise<Response> {
	return app().request(`/guilds/${GUILD}/levelling${path}`, {
		method,
		headers: { "content-type": "application/json" },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
}

async function bodyOf(response: Response): Promise<LevelConfigResponse> {
	return (await response.json()) as LevelConfigResponse;
}

describe("reading the configuration", () => {
	/** The migration off the old single-`roleId` shape happens in one place, and the web inherits it. */
	it("migrates an old document exactly as the Discord panel does", async () => {
		stored.mockResolvedValue({ guildId: GUILD, isDisabled: false, roleId: ROLE, multiplier: 3 } as never);

		const config = await bodyOf(await send("GET", ""));

		expect(config.boosts).toEqual([{ roleId: ROLE, multiplier: 3 }]);
		expect(config.enabled).toBe(true);
	});
});

describe("patching the configuration", () => {
	/** The stored field is the inverse, and getting it backwards is silent. */
	it("writes isDisabled as the opposite of enabled", async () => {
		await send("PATCH", "", { enabled: true });

		expect(saved).toHaveBeenCalledWith(GUILD, { isDisabled: false });
	});

	/** `null` means "reply wherever they were talking", and is a real value rather than an absent one. */
	it("can clear the announcement channel", async () => {
		await send("PATCH", "", { levelUpChannelId: null });

		expect(saved).toHaveBeenCalledWith(GUILD, { levelUpChannelId: null });
	});

	it("refuses a channel id that is not a snowflake", async () => {
		expect((await send("PATCH", "", { levelUpChannelId: "nope" })).status).toBe(400);
		expect(saved).not.toHaveBeenCalled();
	});

	it("refuses a field the schema does not declare", async () => {
		await send("PATCH", "", { isDisabled: true });

		expect(saved).toHaveBeenCalledWith(GUILD, {});
	});

	/** The overview's recent-changes card shows this line, so it has to say what happened. */
	it("records what changed, in words", async () => {
		await send("PATCH", "", { enabled: false });

		expect(audited).toHaveBeenCalledWith(
			expect.objectContaining({ action: "levelling.update", summary: "Turned levelling off", actorTag: "someone" }),
		);
	});
});

describe("the boost list", () => {
	/** The same limit the Discord panel enforces, or the two surfaces disagree. */
	it("refuses more boosts than the panel can render", async () => {
		const tooMany = Array.from({ length: 6 }, (_, index) => ({
			roleId: `30000000000000000${String(index)}`,
			multiplier: 2,
		}));

		expect((await send("PUT", "/boosts", tooMany)).status).toBe(400);
		expect(saved).not.toHaveBeenCalled();
	});

	it("refuses a multiplier outside the range", async () => {
		expect((await send("PUT", "/boosts", [{ roleId: ROLE, multiplier: 99 }])).status).toBe(400);
		expect((await send("PUT", "/boosts", [{ roleId: ROLE, multiplier: 0 }])).status).toBe(400);
	});

	/** Two entries for one role would give the same question two answers. */
	it("refuses the same role twice", async () => {
		const response = await send("PUT", "/boosts", [
			{ roleId: ROLE, multiplier: 2 },
			{ roleId: ROLE, multiplier: 4 },
		]);

		expect(response.status).toBe(400);
	});
});

describe("the reward list", () => {
	it("refuses a level beyond the cap", async () => {
		expect((await send("PUT", "/rewards", [{ level: 9_999, roleId: ROLE }])).status).toBe(400);
	});

	it("refuses two rewards for the same level", async () => {
		const response = await send("PUT", "/rewards", [
			{ level: 5, roleId: ROLE },
			{ level: 5, roleId: OTHER_ROLE },
		]);

		expect(response.status).toBe(400);
	});

	/** A guild may deliberately point two levels at one role, and that is not the same mistake. */
	it("allows one role to be the reward for two levels", async () => {
		const response = await send("PUT", "/rewards", [
			{ level: 5, roleId: ROLE },
			{ level: 10, roleId: ROLE },
		]);

		expect(response.status).toBe(200);
	});
});

describe("the ignore lists", () => {
	it("refuses more than the panel's limits", async () => {
		const channels = Array.from({ length: 11 }, (_, index) => `40000000000000000${String(index)}`);

		expect((await send("PUT", "/ignores", { channelIds: channels, roleIds: [] })).status).toBe(400);
	});

	it("needs both lists, so a partial body cannot silently clear one", async () => {
		expect((await send("PUT", "/ignores", { channelIds: [CHANNEL] })).status).toBe(400);
	});
});

describe("ignoring channels and categories", () => {
	beforeEach(() => {
		readsAsOwner = false;
	});
	afterEach(() => {
		readsAsOwner = true;
	});

	it("offers categories above their channels, without naming one the reader cannot see", async () => {
		stored.mockResolvedValue({ ignoredChannelIds: [CATEGORY, HIDDEN, GONE] } as never);

		const body = (await (await send("GET", "/ignored-channels")).json()) as IgnoredChannels;

		expect(body).toMatchObject({ channelIds: [CATEGORY], hidden: 1 });
		expect(body.channels.map((channel) => channel.name)).toEqual(["Tickets", "ticket-a"]);
	});

	it("saves a category, keeps the hidden channel and forgets the deleted one", async () => {
		stored.mockResolvedValue({ ignoredChannelIds: [CHANNEL, HIDDEN, GONE] } as never);

		expect((await send("PUT", "/ignores", { channelIds: [CATEGORY], roleIds: [] })).status).toBe(200);

		expect(saved).toHaveBeenLastCalledWith(GUILD, { ignoredChannelIds: [HIDDEN, CATEGORY], ignoredRoleIds: [] });
		expect(audited).toHaveBeenLastCalledWith(
			expect.objectContaining({ summary: "Ignoring 2 channels and categories and 0 roles" }),
		);
	});
});

describe("the roles whose colours show on cards", () => {
	/** A custom role is often one person's, so a server can have as many of them as Discord allows roles. */
	it("takes hundreds at once and records the change", async () => {
		const roleIds = Array.from({ length: 250 }, (_, index) => String(300000000000000000n + BigInt(index)));

		expect((await send("PUT", "/card-roles", roleIds)).status).toBe(200);
		expect(saved).toHaveBeenLastCalledWith(GUILD, { cardRoleIds: roleIds });
		expect(audited).toHaveBeenLastCalledWith(expect.objectContaining({ action: "levelling.cards.update" }));
	});

	it("refuses the same role twice and anything that is not a role id", async () => {
		expect((await send("PUT", "/card-roles", [ROLE, ROLE])).status).toBe(400);
		expect((await send("PUT", "/card-roles", ["everyone"])).status).toBe(400);
	});
});

describe("clearing the configuration", () => {
	/** Wiping settings and wiping everyone's XP are very different things, so the answer says which happened. */
	it("says out loud that nobody lost their XP", async () => {
		const body = (await (await send("DELETE", "")).json()) as { message: string };

		expect(body.message).toMatch(/already earned/i);
	});
});

describe("the audit record", () => {
	/** The change did happen, so failing the request over the bookkeeping would be the worse answer. */
	it("still succeeds when the audit write fails", async () => {
		audited.mockRejectedValueOnce(new Error("mongo is down"));

		expect((await send("PATCH", "", { enabled: true })).status).toBe(200);
	});
});
