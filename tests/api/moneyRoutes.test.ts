import { Collection, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { Hono } from "hono";
import { answerLikeTheApp, withSession } from "../helpers/apiHarness";
import { type ApiBindings } from "@api/context";
import { money } from "@api/routes/money";
import { type TestifyClient } from "@core/client";
import { findAccess } from "@database/repositories/dashboardAccessRepository";
import { moneyDaysBetween, moneyRecordEnds } from "@database/repositories/economySnapshotRepository";
import { type AccessArea } from "@testify/shared";

jest.mock("@database/repositories/economySnapshotRepository", () => ({
	moneyDaysBetween: jest.fn(() => Promise.resolve([])),
	moneyRecordEnds: jest.fn(() => Promise.resolve({ first: null, firstCounted: null, newest: null })),
}));
jest.mock("@database/repositories/economyOpeningRepository", () => ({
	openedAt: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/dashboardAccessRepository", () => ({
	findAccess: jest.fn(() => Promise.resolve(null)),
	markAccessSeen: jest.fn(() => Promise.resolve()),
}));

const MINE = "900000000000000001";
const THEIRS = "900000000000000002";
const MANAGER = "100000000000000002";
const MEMBER = "100000000000000003";

const days = jest.mocked(moneyDaysBetween);

function guildWith(id: string, holds: Record<string, bigint>): unknown {
	const members = new Collection(
		Object.entries(holds).map(([userId, flags]) => [
			userId,
			{ id: userId, permissions: new PermissionsBitField(flags) },
		]),
	);
	const fetch = (request: string | { user: string }): Promise<unknown> => {
		const found = members.get(typeof request === "string" ? request : request.user);
		return found === undefined ? Promise.reject(new Error("Unknown Member")) : Promise.resolve(found);
	};
	return { id, name: "Server", members: { me: {}, cache: members, fetch } };
}

async function ask(userId: string, path: string, method = "GET"): Promise<Response> {
	const guilds = new Collection<string, unknown>([
		[MINE, guildWith(MINE, { [MANAGER]: PermissionFlagsBits.ManageGuild, [MEMBER]: PermissionFlagsBits.SendMessages })],
		[THEIRS, guildWith(THEIRS, {})],
	]);
	const client = { guilds: { cache: guilds }, isOwner: () => false, logger: { error: jest.fn(), debug: jest.fn() } };
	const app = new Hono<ApiBindings>();
	withSession(app, client as unknown as TestifyClient, { userId, username: "someone" });
	app.route("/api/guilds/:guildId/money", money);
	answerLikeTheApp(app);
	return app.request(`/api/guilds/${path}`, { method });
}

const given = (areas: AccessArea[]) => jest.mocked(findAccess).mockResolvedValue({ areas } as never);

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(findAccess).mockResolvedValue(null);
});

describe("GET /money", () => {
	it("answers a manager with their own server's figures, over the periods on offer only", async () => {
		expect((await ask(MANAGER, `${MINE}/money`)).status).toBe(200);
		expect(days.mock.calls.map(([guildId]) => guildId)).toEqual([MINE]);
		expect((await ask(MANAGER, `${MINE}/money?days=90`)).status).toBe(200);
		expect((await ask(MANAGER, `${MINE}/money?days=3650`)).status).toBe(400);
	});

	it("reads nothing for somebody of another server, whatever id they send beside the path", async () => {
		expect((await ask(MANAGER, `${THEIRS}/money?guildId=${MINE}`)).status).toBeGreaterThanOrEqual(400);
		expect(days).not.toHaveBeenCalled();
		await ask(MANAGER, `${MINE}/money?guildId=${THEIRS}`);
		expect(days.mock.calls.every(([guildId]) => guildId === MINE)).toBe(true);
		expect(jest.mocked(moneyRecordEnds).mock.calls.every(([guildId]) => guildId === MINE)).toBe(true);
	});

	it("needs Manage Server or a grant of the Live economy screen it is part of", async () => {
		expect((await ask(MEMBER, `${MINE}/money`)).status).toBe(403);
		given(["economy", "lottery"]);
		expect((await ask(MEMBER, `${MINE}/money`)).status).toBe(403);
		expect(days).not.toHaveBeenCalled();
		// What a grant of the Money screen still holds from before it became part of that one.
		given(["money" as AccessArea]);
		expect((await ask(MEMBER, `${MINE}/money`)).status).toBe(403);
		given(["live-economy"]);
		expect((await ask(MEMBER, `${MINE}/money`)).status).toBe(200);
	});

	it("has nothing that writes", async () => {
		for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
			expect((await ask(MANAGER, `${MINE}/money`, method)).status).toBe(404);
		}
	});
});
