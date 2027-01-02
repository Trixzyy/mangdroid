import { Collection, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { Hono } from "hono";
import { answerLikeTheApp, withSession } from "../helpers/apiHarness";
import { type ApiBindings } from "@api/context";
import { liveEconomy } from "@api/routes/liveEconomy";
import { type TestifyClient } from "@core/client";
import { findAccess } from "@database/repositories/dashboardAccessRepository";
import { accountsForLive } from "@database/repositories/economyRepository";
import { type AccessArea } from "@testify/shared";

jest.mock("@database/repositories/economyRepository", () => ({
	...jest.requireActual<object>("@database/repositories/economyRepository"),
	accountsForLive: jest.fn(() => Promise.resolve([])),
}));
jest.mock("@database/repositories/economySnapshotRepository", () => ({
	heldNow: jest.fn(() => Promise.resolve(0)),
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

const accounts = jest.mocked(accountsForLive);

const MINE = "900000000000000001";
const THEIRS = "900000000000000002";
const MANAGER = "100000000000000002";
const MEMBER = "100000000000000003";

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
	app.route("/api/guilds/:guildId/live-economy", liveEconomy);
	answerLikeTheApp(app);
	return app.request(`/api/guilds/${path}`, { method });
}

const given = (areas: AccessArea[]) => jest.mocked(findAccess).mockResolvedValue({ areas } as never);

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(findAccess).mockResolvedValue(null);
});

describe("GET /live-economy", () => {
	it("answers a manager with their own server, over the periods on offer only", async () => {
		expect((await ask(MANAGER, `${MINE}/live-economy`)).status).toBe(200);
		expect((await ask(MANAGER, `${MINE}/live-economy?window=month&guildId=${THEIRS}`)).status).toBe(200);
		expect(accounts.mock.calls).toEqual([[MINE], [MINE]]);
		expect((await ask(MANAGER, `${MINE}/live-economy?window=decade`)).status).toBe(400);
	});

	it("reads nothing for somebody of another server", async () => {
		expect((await ask(MANAGER, `${THEIRS}/live-economy?guildId=${MINE}`)).status).toBeGreaterThanOrEqual(400);
		expect(accounts).not.toHaveBeenCalled();
	});

	it("needs Manage Server or a grant of this very screen, since it names members", async () => {
		given(["economy", "money" as AccessArea]);
		expect((await ask(MEMBER, `${MINE}/live-economy`)).status).toBe(403);
		expect(accounts).not.toHaveBeenCalled();
		given(["live-economy"]);
		expect((await ask(MEMBER, `${MINE}/live-economy`)).status).toBe(200);
	});

	it("has nothing that writes", async () => {
		for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
			expect((await ask(MANAGER, `${MINE}/live-economy`, method)).status).toBe(404);
		}
	});
});
