import { ChannelType, Collection } from "discord.js";
import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { sticky } from "@api/routes/sticky";
import { type TestifyClient } from "@core/client";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { listSticky, removeSticky, setSticky } from "@database/repositories/stickyRepository";
import { problemText } from "@lib/format/problemText.util";
import { STICKY_LIMITS, stickyBlocked, type StickyList, stickyPut } from "@testify/shared";
import { answerLikeTheApp, withSession } from "@tests/helpers/apiHarness";

jest.mock("@database/repositories/stickyRepository", () => ({
	listSticky: jest.fn(() => Promise.resolve([])),
	removeSticky: jest.fn(),
	setSticky: jest.fn(() => Promise.resolve({})),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));

const GUILD = "900000000000000001";
const OWNER = "100000000000000001";
const CHANNEL = "400000000000000001";
const READ_ONLY = "400000000000000002";
const ELSEWHERE = "400000000000000009";

const listed = jest.mocked(listSticky);
const saved = jest.mocked(setSticky);
const removed = jest.mocked(removeSticky);
const audited = jest.mocked(recordAudit);

function entry(channelId: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
	return { guildId: GUILD, channelId, message: "Read the rules", cap: 5, count: 0, lastMessageId: null, ...overrides };
}

function app(): Hono<ApiBindings> {
	const channels = new Collection<string, unknown>();
	const guild = {
		id: GUILD,
		name: "Test Server",
		members: { me: {} },
		channels: { cache: channels, fetch: (id: string) => Promise.resolve(channels.get(id) ?? null) },
	};
	for (const [id, missing] of [
		[CHANNEL, []],
		[READ_ONLY, ["SendMessages"]],
	] as const) {
		channels.set(id, {
			id,
			guild,
			type: ChannelType.GuildText,
			isSendable: () => true,
			isTextBased: () => true,
			isThread: () => false,
			permissionsFor: () => ({ has: () => missing.length === 0, missing: () => missing }),
		});
	}
	const client = {
		user: { id: "200000000000000002" },
		guilds: { cache: new Collection<string, unknown>([[GUILD, guild]]) },
		isOwner: (id: string) => id === OWNER,
		logger: { error: jest.fn() },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	withSession(instance, client, { userId: OWNER, username: "someone" });
	instance.route("/guilds/:guildId/sticky", sticky);
	answerLikeTheApp(instance);

	return instance;
}

async function send(method: string, path = "", body?: unknown): Promise<Response> {
	return app().request(`/guilds/${GUILD}/sticky${path}`, {
		method,
		headers: { "content-type": "application/json" },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
}

beforeEach(() => {
	jest.clearAllMocks();
	listed.mockResolvedValue([]);
	removed.mockResolvedValue(entry(CHANNEL) as never);
});

describe("GET /sticky", () => {
	it("reports the limit alongside the entries, so the form knows when to stop", async () => {
		const body = (await (await send("GET")).json()) as StickyList;

		expect(body).toEqual({ limit: STICKY_LIMITS.maxPerGuild, entries: [] });
	});

	/** The bot losing Send Messages is the usual reason a sticky stops appearing, and the page has to show it. */
	it("reports a channel the bot can no longer post in", async () => {
		listed.mockResolvedValue([entry(ELSEWHERE)] as never);

		const body = (await (await send("GET")).json()) as StickyList;

		expect(body.entries[0]?.canSend).toBe(false);
	});
});

describe("PUT /sticky", () => {
	/** A channel id from another server would otherwise write a row the bot can never post. */
	it("refuses a channel that is not in this server", async () => {
		const response = await send("PUT", "", { channelId: ELSEWHERE, message: "hi", cap: 5 });

		expect(response.status).toBe(400);
		expect(saved).not.toHaveBeenCalled();
	});

	it("refuses a channel the bot cannot post in, as the command does", async () => {
		const response = await send("PUT", "", { channelId: READ_ONLY, message: "hi", cap: 5 });

		expect(response.status).toBe(400);
		expect(saved).not.toHaveBeenCalled();
	});

	it("refuses a new entry once the server is full", async () => {
		listed.mockResolvedValue(
			Array.from({ length: STICKY_LIMITS.maxPerGuild }, (_, i) => entry(`50000000000000000${String(i)}`)) as never,
		);

		const response = await send("PUT", "", { channelId: CHANNEL, message: "hi", cap: 5 });

		expect(response.status).toBe(400);
		expect(saved).not.toHaveBeenCalled();
	});

	/** Being full must not block editing what is already there, or a full server could never fix a typo. */
	it("still edits an existing entry when the server is full", async () => {
		listed.mockResolvedValue([
			entry(CHANNEL),
			...Array.from({ length: STICKY_LIMITS.maxPerGuild - 1 }, (_, i) => entry(`40000000000000001${String(i)}`)),
		] as never);

		const response = await send("PUT", "", { channelId: CHANNEL, message: "Edited", cap: 5 });

		expect(response.status).toBe(200);
		expect(saved).toHaveBeenCalled();
	});

	it("refuses HTML in the message", async () => {
		const response = await send("PUT", "", { channelId: CHANNEL, message: "<script>x</script>", cap: 5 });

		expect(response.status).toBe(400);
		expect(saved).not.toHaveBeenCalled();
	});
});

describe("DELETE /sticky/:channelId", () => {
	/** Two tabs open, both pressing Remove: the second finds nothing, which is a 404 rather than a 500. */
	it("answers 404 when there was nothing to remove", async () => {
		removed.mockResolvedValue(null);

		const response = await send("DELETE", `/${CHANNEL}`);

		expect(response.status).toBe(404);
		expect(audited).not.toHaveBeenCalled();
	});

	it("refuses a channel id that is not a snowflake", async () => {
		const response = await send("DELETE", "/not-an-id");

		expect(response.status).toBe(400);
		expect(removed).not.toHaveBeenCalled();
	});
});

describe("stickyPut", () => {
	const channelId = "400000000000000001";

	it("refuses a cap outside what the bot will count to, a channel that is not one, and an empty or long message", () => {
		const refused = {
			"a cap of 0": { channelId, message: "hi", cap: 0 },
			"a cap past the most": { channelId, message: "hi", cap: STICKY_LIMITS.maxCap + 1 },
			"a channel that is not a snowflake": { channelId: "not-an-id", message: "hi", cap: 5 },
			"an empty message": { channelId, message: "   ", cap: 5 },
			"a message past the limit": { channelId, message: "x".repeat(2_001), cap: 5 },
		};

		const accepted = Object.entries(refused).filter(([, body]) => stickyPut.safeParse(body).success);
		expect(accepted.map(([name]) => name)).toEqual([]);
		expect(stickyPut.safeParse({ channelId, message: "hi", cap: 5 }).success).toBe(true);
	});

	/** The number arrives from a form as a string, so it has to coerce rather than refuse. */
	it("takes a cap that arrived as text", () => {
		expect(stickyPut.parse({ channelId, message: "hi", cap: "8" }).cap).toBe(8);
	});

	/** A sticky is posted into a channel, so the same markup refusal as every other free-text field applies. */
	it("refuses HTML but keeps Discord syntax", () => {
		expect(stickyPut.safeParse({ channelId, message: "<b>hi</b>", cap: 5 }).success).toBe(false);
		expect(stickyPut.safeParse({ channelId, message: "Read <#400000000000000002>", cap: 5 }).success).toBe(true);
	});
});

describe("stickyBlocked", () => {
	/** One sticky per channel is a unique index underneath, so the form has to say so rather than 500. */
	it("refuses a channel that already has one", () => {
		expect(problemText(stickyBlocked({ channelId: "1", message: "hi" }, ["1"]))).toMatch(/already has a sticky/i);
	});

	it("refuses an empty message", () => {
		expect(problemText(stickyBlocked({ channelId: "1", message: "  " }, []))).toMatch(/something to say/i);
	});
});
