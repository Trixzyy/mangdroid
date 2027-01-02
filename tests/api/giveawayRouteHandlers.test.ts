import { Collection, type Guild, PermissionFlagsBits } from "discord.js";
import { Hono } from "hono";
import { answerLikeTheApp, withSession } from "../helpers/apiHarness";
import { type ApiBindings } from "@api/context";
import { giveaways } from "@api/routes/giveaways";
import { type TestifyClient } from "@core/client";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { findGiveaway } from "@database/repositories/giveawayRepository";
import {
	changeGiveaway,
	deleteGiveaway,
	endGiveaway,
	rerollGiveaway,
	startGiveaway,
	startGiveawayNow,
} from "@lib/giveaways";

const GUILD = "900000000000000001";
const ACTOR = "100000000000000002";
const THEIRS = "b".repeat(24);
const OURS = "a".repeat(24);
const CHANNEL = "400000000000000001";

jest.mock("@lib/giveaways", () => ({
	listGiveaways: jest.fn(() => Promise.resolve([])),
	unavailableKinds: jest.fn(() => Promise.resolve(["streak"])),
	changeGiveaway: jest.fn(() => Promise.resolve()),
	startGiveawayNow: jest.fn(() => Promise.resolve()),
	startGiveaway: jest.fn(() => Promise.resolve()),
	endGiveaway: jest.fn(() => Promise.resolve()),
	rerollGiveaway: jest.fn(() => Promise.resolve()),
	deleteGiveaway: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/giveawayRepository", () => ({
	findGiveaway: jest.fn((_guildId: string, id: string) => Promise.resolve(id === OURS ? { id, prize: "Nitro" } : null)),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));

let administrator = true;

function app(): Hono<ApiBindings> {
	const has = (flags: bigint | bigint[]) =>
		administrator || ![flags].flat().includes(PermissionFlagsBits.Administrator);
	const actor = { id: ACTOR, permissions: { has } };
	const guild = {
		id: GUILD,
		name: "Test Server",
		members: { fetch: jest.fn(() => Promise.resolve(actor)) },
		channels: { cache: new Collection<string, unknown>([[CHANNEL, { id: CHANNEL }]]) },
	} as unknown as Guild;
	const client = {
		guilds: { cache: new Collection<string, unknown>([[GUILD, guild]]) },
		isOwner: () => false,
		logger: { error: jest.fn() },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	withSession(instance, client, { userId: ACTOR, username: "someone" });
	instance.route("/guilds/:guildId/giveaways", giveaways);
	answerLikeTheApp(instance);
	return instance;
}

const send = (method: string, path: string, body?: unknown): Promise<Response> =>
	Promise.resolve(
		app().request(`/guilds/${GUILD}/giveaways${path}`, {
			method,
			headers: { "content-type": "application/json" },
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
		}),
	);

beforeEach(() => {
	jest.clearAllMocks();
	administrator = true;
});

describe("the giveaway routes", () => {
	/** A manager here must not reach another server's giveaway by its id. */
	it.each([
		["PUT", `/${THEIRS}`, changeGiveaway],
		["POST", `/${THEIRS}/start`, startGiveawayNow],
		["POST", `/${THEIRS}/end`, endGiveaway],
		["POST", `/${THEIRS}/reroll`, rerollGiveaway],
		["DELETE", `/${THEIRS}`, deleteGiveaway],
	])("refuses %s %s for a giveaway in another server", async (method, path, action) => {
		const response = await send(method, path);

		expect(response.status).toBe(404);
		expect(await response.json()).toMatchObject({ error: { code: "giveaway_not_found" } });
		expect(action).not.toHaveBeenCalled();
		expect(recordAudit).not.toHaveBeenCalled();
	});

	it("refuses an id that is not a giveaway's before looking anything up", async () => {
		expect((await send("POST", "/not-an-id/end")).status).toBe(400);
		expect(findGiveaway).not.toHaveBeenCalled();
	});

	const draft = { channelId: CHANNEL, prize: "A copy of the game", winnerCount: 1, durationMs: 3_600_000 };

	it("starts a giveaway now, hosted by whoever is signed in", async () => {
		expect((await send("POST", "", draft)).status).toBe(200);
		expect(startGiveaway).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ id: GUILD }),
			{
				...draft,
				description: "",
				startAt: null,
				hostedBy: ACTOR,
				gift: null,
				requirements: [],
				anyRequirement: false,
			},
			{ mayGive: true },
		);
		expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "giveaway.start" }));
	});

	it("schedules one for the moment it was given, and says so in the audit log", async () => {
		const startAt = "2027-01-02T18:00:00.000Z";

		expect((await send("POST", "", { ...draft, startAt })).status).toBe(200);
		expect(startGiveaway).toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
			expect.objectContaining({ startAt: new Date(startAt) }),
			{ mayGive: true },
		);
		expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "giveaway.schedule" }));
	});

	/** A field left out must stay left out, or saving the prize would put an old end back. */
	it("passes on only what was changed", async () => {
		expect((await send("PUT", `/${OURS}`, { winnerCount: 3 })).status).toBe(200);
		expect(changeGiveaway).toHaveBeenLastCalledWith(
			expect.anything(),
			expect.anything(),
			OURS,
			{ winnerCount: 3 },
			{ mayGive: true },
		);

		const endAt = "2027-01-02T18:00:00.000Z";
		expect((await send("PUT", `/${OURS}`, { endAt })).status).toBe(200);
		expect(changeGiveaway).toHaveBeenLastCalledWith(
			expect.anything(),
			expect.anything(),
			OURS,
			{
				endAt: new Date(endAt),
			},
			{ mayGive: true },
		);
	});

	/** `/giveaway` asks Manage Server and `/give` Administrator, so a manager must not give things out this way. */
	it("tells the action when somebody may not give things out, and offers them nothing to give", async () => {
		const gift = { kind: "title", id: "big_spender", amount: 1 };
		const body = await (await send("POST", "", { ...draft, gift })).json();
		expect(body).toMatchObject({ gifts: expect.arrayContaining([expect.objectContaining({ id: "big_spender" })]) });
		expect(recordAudit).toHaveBeenCalledWith(
			expect.objectContaining({ summary: "Started a giveaway for A copy of the game, which hands over Big Spender" }),
		);

		administrator = false;
		expect(await (await send("POST", "", { ...draft, gift })).json()).toMatchObject({ gifts: null });
		await send("PUT", `/${OURS}`, { winnerCount: 20 });
		await send("POST", `/${OURS}/reroll`, {});
		for (const action of [startGiveaway, changeGiveaway, rerollGiveaway]) {
			expect(jest.mocked(action).mock.lastCall?.at(-1)).toEqual({ mayGive: false });
		}
	});

	it("draws every winner again, or replaces the one it names", async () => {
		await send("POST", `/${OURS}/reroll`, {});
		await send("POST", `/${OURS}/reroll`, { winnerId: ACTOR });

		expect(jest.mocked(rerollGiveaway).mock.calls.map((call) => call[3])).toEqual([null, ACTOR]);
	});

	it("passes on who can enter, refuses what makes no sense, and says what is off here", async () => {
		const requirements = [{ kind: "level", count: 10 }];

		const response = await send("PUT", `/${OURS}`, { requirements, anyRequirement: true });
		expect(await response.json()).toMatchObject({ unavailable: ["streak"] });
		expect(jest.mocked(changeGiveaway).mock.lastCall?.[3]).toEqual({ requirements, anyRequirement: true });

		for (const wrong of [
			[{ kind: "level", count: 0 }],
			[
				{ kind: "level", count: 1 },
				{ kind: "level", count: 2 },
			],
			[{ kind: "roles", roleIds: ["not-an-id"] }],
			[{ kind: "shoeSize", count: 9 }],
		]) {
			expect((await send("PUT", `/${OURS}`, { requirements: wrong })).status).toBe(400);
		}
		expect(changeGiveaway).toHaveBeenCalledTimes(1);
	});

	it("refuses a channel that is not in this server, to start one or to move one", async () => {
		const channelId = "400000000000000077";

		expect((await send("POST", "", { ...draft, channelId })).status).toBe(400);
		expect((await send("PUT", `/${OURS}`, { channelId })).status).toBe(400);
		expect(startGiveaway).not.toHaveBeenCalled();
		expect(changeGiveaway).not.toHaveBeenCalled();
	});
});
