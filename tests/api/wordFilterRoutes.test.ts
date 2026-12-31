import { Collection, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { Hono } from "hono";
import { answerLikeTheApp, withSession } from "../helpers/apiHarness";
import { type ApiBindings } from "@api/context";
import { wordFilter } from "@api/routes/wordFilter";
import { type TestifyClient } from "@core/client";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { getWordFilter, saveWordFilter } from "@database/repositories/wordFilterRepository";
import { WORD_FILTER_DEFAULTS } from "@testify/shared";

jest.mock("@database/repositories/wordFilterRepository", () => ({
	getWordFilter: jest.fn(),
	saveWordFilter: jest.fn(() => Promise.resolve()),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));

const GUILD = "900000000000000001";
const OWNER = "100000000000000001";

function app(): Hono<ApiBindings> {
	const guild = {
		id: GUILD,
		name: "Test Server",
		channels: { cache: new Map() },
		roles: { cache: new Map() },
		members: { me: { permissions: new PermissionsBitField([PermissionFlagsBits.ManageMessages]) } },
	};
	const client = {
		guilds: { cache: new Collection<string, unknown>([[GUILD, guild]]) },
		isOwner: (id: string) => id === OWNER,
		logger: { error: jest.fn() },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	withSession(instance, client, { userId: OWNER, username: "someone" });
	instance.route("/guilds/:guildId/word-filter", wordFilter);
	answerLikeTheApp(instance);
	return instance;
}

async function send(method: string, body?: unknown): Promise<Response> {
	return app().request(`/guilds/${GUILD}/word-filter`, {
		method,
		headers: { "content-type": "application/json" },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(getWordFilter).mockResolvedValue({ ...WORD_FILTER_DEFAULTS });
});

describe("the word filter routes", () => {
	it("reads the settings with what the bot is missing for them", async () => {
		const response = await send("GET");
		const body = (await response.json()) as { slurs: boolean; botMissing: string[] };

		expect(response.status).toBe(200);
		expect(body.slurs).toBe(true);
		expect(body.botMissing).toEqual(["ManageNicknames"]);
	});

	it("refuses an empty change, a word with no letters and an action nobody offers, with nothing written", async () => {
		expect((await send("PATCH", {})).status).toBe(400);
		expect((await send("PATCH", { customWords: ["1234"] })).status).toBe(400);
		expect((await send("PATCH", { slursActions: ["ban"] })).status).toBe(400);
		expect(saveWordFilter).not.toHaveBeenCalled();
		expect(recordAudit).not.toHaveBeenCalled();
	});

	it("saves a cleaned word list and writes the change down with what it replaced", async () => {
		const response = await send("PATCH", { custom: true, customWords: ["Spoiler", "spoiler", "  leak "] });

		expect(response.status).toBe(200);
		expect(saveWordFilter).toHaveBeenCalledWith(
			GUILD,
			expect.objectContaining({ custom: true, customWords: ["Spoiler", "leak"] }),
			OWNER,
		);
		expect(recordAudit).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "word-filter.update",
				summary: "Started filtering your own words, Changed the blocked words",
			}),
		);
	});
});
