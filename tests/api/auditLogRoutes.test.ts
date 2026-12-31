import { ChannelType, Collection, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { Hono } from "hono";
import { answerLikeTheApp, withSession } from "../helpers/apiHarness";
import { type ApiBindings } from "@api/context";
import { auditLog } from "@api/routes/auditLog";
import { type TestifyClient } from "@core/client";
import {
	getAuditIgnored,
	getAuditLogConfig,
	getAuditMedia,
	setAuditIgnored,
	setAuditLogConfig,
	setAuditMedia,
} from "@database/repositories/auditLogRepository";
import { recordAudit } from "@database/repositories/dashboardAuditRepository";
import { MediaCache } from "@lib/moderation/mediaCache.util";
import {
	AUDIT_EVENTS,
	AUDIT_MEDIA_DEFAULTS,
	type AuditLogConfigResponse,
	type AuditMediaResponse,
} from "@testify/shared";

jest.mock("@database/repositories/auditLogRepository", () => ({
	disableAuditLog: jest.fn(() => Promise.resolve(true)),
	getAuditLogConfig: jest.fn(() => Promise.resolve(null)),
	setAuditLogConfig: jest.fn(() => Promise.resolve({})),
	getAuditIgnored: jest.fn(() => Promise.resolve(null)),
	getAuditMedia: jest.fn(() => Promise.resolve(null)),
	setAuditIgnored: jest.fn(() => Promise.resolve(null)),
	setAuditMedia: jest.fn(() => Promise.resolve(null)),
}));
jest.mock("@database/repositories/dashboardAuditRepository", () => ({ recordAudit: jest.fn(() => Promise.resolve()) }));

const GUILD = "900000000000000001";
const OWNER = "100000000000000001";
const CHANNEL = "400000000000000001";

const stored = jest.mocked(getAuditLogConfig);
const saved = jest.mocked(setAuditLogConfig);
const audited = jest.mocked(recordAudit);
const media = new MediaCache(1_000, 1_000);
const GONE = "400000000000000099";
const listed = new Collection<string, unknown>([
	[CHANNEL, { id: CHANNEL, name: "general", type: ChannelType.GuildText, parentId: null, position: 0 }],
]);
let botHolds: bigint = PermissionsBitField.All;

function app(): Hono<ApiBindings> {
	const guild = {
		id: GUILD,
		name: "Test Server",
		premiumTier: 2,
		members: { me: {} },
		channels: { cache: listed, fetch: () => Promise.resolve(channel) },
	};
	const channel = {
		guild,
		isSendable: () => true,
		isTextBased: () => true,
		isThread: () => false,
		permissionsFor: () => new PermissionsBitField(botHolds),
		toString: () => `<#${CHANNEL}>`,
	};
	const client = {
		auditMedia: media,
		guilds: { cache: new Collection<string, unknown>([[GUILD, guild]]) },
		isOwner: (id: string) => id === OWNER,
		logger: { error: jest.fn() },
	} as unknown as TestifyClient;

	const instance = new Hono<ApiBindings>();
	withSession(instance, client, { userId: OWNER, username: "someone" });
	instance.route("/guilds/:guildId/audit-log", auditLog);
	answerLikeTheApp(instance);

	return instance;
}

async function send(method: string, body?: unknown, path = ""): Promise<Response> {
	return app().request(`/guilds/${GUILD}/audit-log${path}`, {
		method,
		headers: { "content-type": "application/json" },
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	});
}

async function bodyOf(response: Response): Promise<AuditLogConfigResponse> {
	return (await response.json()) as AuditLogConfigResponse;
}

function configured(enabledLogs: string[] = ["all"]): void {
	stored.mockResolvedValue({ guildId: GUILD, channelId: CHANNEL, enabledLogs } as never);
}

beforeEach(() => {
	jest.clearAllMocks();
	stored.mockResolvedValue(null);
});

describe("reading the configuration", () => {
	/** The bot stores "off" as no record at all, so a form still needs something to render. */
	it("gives an unconfigured guild something to render rather than a 404", async () => {
		const config = await bodyOf(await send("GET"));

		expect(config.enabled).toBe(false);
		expect(config.channelId).toBeNull();
		expect(config.events).toHaveLength(AUDIT_EVENTS.length);
	});

	/** `all` is a shorthand for every event; a checklist has to tick them individually. */
	it("expands the all shorthand into every event", async () => {
		configured(["all"]);

		const config = await bodyOf(await send("GET"));

		expect(config).toMatchObject({ enabled: true, channelId: CHANNEL, all: true });
		expect(config.events).toEqual([...AUDIT_EVENTS]);
	});

	/** A stored event the bot no longer has does not reach the browser. */
	it("drops an event the bot no longer has", async () => {
		configured(["banAdd", "somethingRemoved"]);

		expect((await bodyOf(await send("GET"))).events).toEqual(["banAdd"]);
	});
});

describe("saving the configuration", () => {
	/** Storing every name would freeze the guild at today's list; `all` keeps it opted in to later ones. */
	it("collapses a full selection back to the all shorthand", async () => {
		await send("PUT", { enabled: true, channelId: CHANNEL, events: [...AUDIT_EVENTS] });

		expect(saved).toHaveBeenCalledWith(GUILD, CHANNEL, ["all"]);
	});

	/** The log is embeds, so without Embed Links it looked saved and then posted nothing. */
	it("refuses a channel the bot cannot post an embed in", async () => {
		botHolds = PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages;
		try {
			expect((await send("PUT", { enabled: true, channelId: CHANNEL, events: [...AUDIT_EVENTS] })).status).toBe(400);
			expect(saved).not.toHaveBeenCalled();
		} finally {
			botHolds = PermissionsBitField.All;
		}
	});

	/** The stored record requires a channel, and a log with nowhere to post is not a configuration. */
	it("refuses to turn logging on before a channel is chosen", async () => {
		const response = await send("PUT", { enabled: true, channelId: null, events: ["banAdd"] });

		expect(response.status).toBe(400);
		expect(saved).not.toHaveBeenCalled();
	});

	it("rejects an event name the bot cannot log", async () => {
		const response = await send("PUT", { enabled: true, channelId: CHANNEL, events: ["dropDatabase"] });

		expect(response.status).toBe(400);
		expect(saved).not.toHaveBeenCalled();
	});

	it("rejects a channel id that is not a snowflake", async () => {
		expect((await send("PUT", { enabled: true, channelId: "../../etc/passwd", events: [] })).status).toBe(400);
	});

	/** A partial body would let one field's absence mean "leave it", which is not what a whole-list PUT means. */
	it("rejects a body that omits a field", async () => {
		expect((await send("PUT", { enabled: true })).status).toBe(400);
	});

	/** Every mutation is recorded, and the summary is what the overview's recent-changes card reads. */
	it("writes an audit record saying what changed", async () => {
		configured();

		await send("PUT", { enabled: false, channelId: CHANNEL, events: [] });

		expect(audited).toHaveBeenCalledWith(
			expect.objectContaining({ action: "audit-log.update", summary: "Turned audit logging off" }),
		);
	});
});

describe("media copies", () => {
	const on = { ...AUDIT_MEDIA_DEFAULTS, enabled: true };

	it("says copies need an audit log first, and what the server can post", async () => {
		const answer = (await (await send("GET", undefined, "/media")).json()) as AuditMediaResponse;

		expect(answer).toEqual({ available: false, media: AUDIT_MEDIA_DEFAULTS, uploadMb: 50, hostAllows: true });
	});

	it("refuses to turn copies on in a server with no audit log", async () => {
		const response = await send("PUT", on, "/media");

		expect(response.status).toBe(400);
		expect(setAuditMedia).not.toHaveBeenCalled();
	});

	it("saves the settings and records the change", async () => {
		jest.mocked(getAuditMedia).mockResolvedValueOnce(AUDIT_MEDIA_DEFAULTS).mockResolvedValueOnce(on);
		jest.mocked(setAuditMedia).mockResolvedValue(on);

		const response = await send("PUT", { ...on, kinds: ["image", "image"] }, "/media");

		expect(response.status).toBe(200);
		expect(setAuditMedia).toHaveBeenCalledWith(GUILD, { ...on, kinds: ["image"] });
		expect(audited).toHaveBeenCalledWith(
			expect.objectContaining({ action: "audit-log.media", summary: "Turned on media copies in the audit log" }),
		);
	});

	/** Only the offered sizes and times, so a request cannot ask for an hour's worth of 500 MB files. */
	it("refuses a size or a time no list offers, and a field it does not know", async () => {
		jest.mocked(getAuditMedia).mockResolvedValue(AUDIT_MEDIA_DEFAULTS);

		expect((await send("PUT", { ...on, maxMb: 500 }, "/media")).status).toBe(400);
		expect((await send("PUT", { ...on, keepMinutes: 10_000 }, "/media")).status).toBe(400);
		expect((await send("PUT", { ...on, kinds: [] }, "/media")).status).toBe(400);
		expect((await send("PUT", { ...on, extra: true }, "/media")).status).toBe(400);
		expect(setAuditMedia).not.toHaveBeenCalled();
	});

	/** Turning the log off leaves nothing held for it. */
	it("drops held copies when audit logging is turned off", async () => {
		media.hold("1", {
			guildId: GUILD,
			authorId: "2",
			adultOnly: false,
			files: [{ attachmentId: "3", name: "a.png", data: Buffer.alloc(10), spoiler: false }],
			expiresAt: Date.now() + 60_000,
		});

		await send("PUT", { enabled: false, channelId: null, events: [] });

		expect(media.take("1")).toBeNull();
	});
});

describe("ignored channels", () => {
	it("refuses while the server has no audit log", async () => {
		expect((await send("PUT", { channelIds: [CHANNEL] }, "/ignored")).status).toBe(400);
		expect(setAuditIgnored).not.toHaveBeenCalled();
	});

	it("saves the list, drops a channel deleted since, and records who changed it", async () => {
		jest.mocked(getAuditIgnored).mockResolvedValue([GONE]);

		const response = await send("PUT", { channelIds: [CHANNEL] }, "/ignored");

		expect(response.status).toBe(200);
		expect(setAuditIgnored).toHaveBeenCalledWith(GUILD, [CHANNEL]);
		expect(audited).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "audit-log.ignored",
				summary: "The audit log now ignores 1 channel or category",
			}),
		);
	});

	it("refuses more than a Discord menu holds, and a field it does not know", async () => {
		jest.mocked(getAuditIgnored).mockResolvedValue([]);
		const many = Array.from({ length: 26 }, (_, index) => `4000000000000000${String(index + 10)}`);

		expect((await send("PUT", { channelIds: many }, "/ignored")).status).toBe(400);
		expect((await send("PUT", { channelIds: [], extra: true }, "/ignored")).status).toBe(400);
		expect(setAuditIgnored).not.toHaveBeenCalled();
	});
});
