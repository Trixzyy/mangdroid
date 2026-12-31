import { Collection, GuildPremiumTier } from "discord.js";
import { getAuditIgnored, getAuditMedia, setAuditMedia } from "@database/repositories/auditLogRepository";
import { MediaCache } from "@lib/moderation/mediaCache.util";
import {
	applyAuditMedia,
	copyMessageMedia,
	downloadFile,
	filesToCopy,
	isDiscordFile,
	readAuditMedia,
	startCopy,
	uploadLimitMb,
} from "@lib/moderation/mediaCopy.util";
import { type LoggedAttachment } from "@lib/moderation/messageMedia.util";
import { AUDIT_MEDIA_DEFAULTS } from "@testify/shared";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/auditLogRepository", () => ({
	getAuditIgnored: jest.fn(() => Promise.resolve([])),
	getAuditMedia: jest.fn(),
	setAuditMedia: jest.fn(),
}));

const MB = 1_024 * 1_024;
const ON = { ...AUDIT_MEDIA_DEFAULTS, enabled: true };
const CDN = "https://cdn.discordapp.com/attachments/1/2/a.png?ex=1";

function file(overrides: Partial<LoggedAttachment> = {}): LoggedAttachment {
	return {
		id: "a1",
		name: "a.png",
		contentType: "image/png",
		size: MB,
		width: 1,
		height: 1,
		duration: null,
		spoiler: false,
		...overrides,
	};
}

function answer(body: Buffer, headers: Record<string, string> = {}, ok = true): Response {
	return new Response(ok ? body : null, { status: ok ? 200 : 404, headers });
}

let fetched: jest.SpyInstance;

beforeEach(() => {
	jest.clearAllMocks();
	fetched = jest.spyOn(global, "fetch").mockResolvedValue(answer(Buffer.from("png")));
});

afterEach(() => fetched.mockRestore());

describe("which files are copied", () => {
	it("follows the server's boost level for what it can post", () => {
		expect(
			[GuildPremiumTier.None, GuildPremiumTier.Tier1, GuildPremiumTier.Tier2, GuildPremiumTier.Tier3].map(
				uploadLimitMb,
			),
		).toEqual([10, 10, 50, 100]);
	});

	it("keeps only the chosen kinds, under the smaller of the server's cap and its upload limit", () => {
		const picked = filesToCopy(
			[
				file({ id: "small" }),
				file({ id: "big", size: 9 * MB }),
				file({ id: "video", contentType: "video/mp4" }),
				file({ id: "doc", contentType: "application/pdf" }),
				file({ id: "voice", duration: 3, contentType: "audio/ogg" }),
			],
			{ ...ON, maxMb: 50 },
			8,
		);

		expect(picked.map((attachment) => attachment.id)).toEqual(["small", "voice"]);
	});

	/** A copy is fetched only from Discord's own hosts, so no address can point the bot elsewhere. */
	it("downloads only from Discord's file hosts, over https", async () => {
		expect([
			isDiscordFile(CDN),
			isDiscordFile("https://media.discordapp.net/a.png"),
			isDiscordFile("http://cdn.discordapp.com/a.png"),
			isDiscordFile("https://cdn.discordapp.com.evil.example/a.png"),
			isDiscordFile("not a url"),
		]).toEqual([true, true, false, false, false]);
		expect(await downloadFile("https://example.com/a.png", MB)).toBeNull();
		expect(fetched).not.toHaveBeenCalled();
	});

	it("refuses a file larger than it claimed, an answer that failed, and a network error", async () => {
		fetched.mockResolvedValueOnce(answer(Buffer.alloc(10), { "content-length": String(2 * MB) }));
		expect(await downloadFile(CDN, MB)).toBeNull();
		fetched.mockResolvedValueOnce(answer(Buffer.alloc(10), {}, false));
		expect(await downloadFile(CDN, MB)).toBeNull();
		fetched.mockRejectedValueOnce(new Error("offline"));
		expect(await downloadFile(CDN, MB)).toBeNull();
		fetched.mockResolvedValueOnce(answer(Buffer.alloc(20)));
		expect(await downloadFile(CDN, 10)).toBeNull();
		expect((await downloadFile(CDN, MB))?.toString()).toBe("png");
		expect(fetched).toHaveBeenLastCalledWith(CDN, expect.objectContaining({ redirect: "error" }));
	});
});

function posted(overrides: Record<string, unknown> = {}) {
	const attachment = { ...file(), url: CDN };
	return {
		id: "m1",
		partial: false,
		content: "",
		guild: { id: "g1", premiumTier: GuildPremiumTier.None },
		guildId: "g1",
		channelId: "c1",
		channel: { nsfw: true, isThread: () => false },
		author: { id: "u1", bot: false },
		attachments: Object.assign(new Map([["a1", attachment]]), {
			map: <T>(fn: (item: typeof attachment) => T) => [fn(attachment)],
		}),
		messageSnapshots: new Collection(),
		stickers: { map: () => [] },
		embeds: [],
		...overrides,
	};
}

describe("copying a new message's media", () => {
	it("holds the files of a covered channel, marked when the channel is age-restricted", async () => {
		jest.mocked(getAuditMedia).mockResolvedValue(ON);
		const client = createMockClient();

		await copyMessageMedia(client, posted() as never);

		const held = client.auditMedia.take("m1");
		expect(held).toMatchObject({ guildId: "g1", authorId: "u1", adultOnly: true });
		expect(held?.files[0]?.data.toString()).toBe("png");
	});

	it("follows a thread's parent for age restriction", async () => {
		jest.mocked(getAuditMedia).mockResolvedValue(ON);
		const client = createMockClient();
		const thread = { isThread: () => true, parent: { nsfw: true } };

		await copyMessageMedia(client, posted({ channel: thread }) as never);

		expect(client.auditMedia.take("m1")?.adultOnly).toBe(true);
	});

	/** Nothing is downloaded where nobody asked for copies: a server off, an uncovered channel, a bot, no files. */
	it("downloads nothing a server did not ask for", async () => {
		const client = createMockClient();
		jest.mocked(getAuditMedia).mockResolvedValueOnce(null);
		await copyMessageMedia(client, posted() as never);
		jest.mocked(getAuditMedia).mockResolvedValueOnce({ ...ON, channelMode: "except", channelIds: ["c1"] });
		await copyMessageMedia(client, posted() as never);
		jest.mocked(getAuditMedia).mockResolvedValueOnce({ ...ON, kinds: ["voice"] });
		await copyMessageMedia(client, posted() as never);
		await copyMessageMedia(client, posted({ author: { id: "b", bot: true } }) as never);
		await copyMessageMedia(createMockClient({ auditMedia: new MediaCache(0, 0) }), posted() as never);

		expect(fetched).not.toHaveBeenCalled();
		expect(client.auditMedia.bytes).toBe(0);
	});

	it("holds nothing when every download failed", async () => {
		jest.mocked(getAuditMedia).mockResolvedValue(ON);
		fetched.mockRejectedValue(new Error("offline"));
		const client = createMockClient();

		await copyMessageMedia(client, posted() as never);

		expect(client.auditMedia.bytes).toBe(0);
	});

	it("never lets a failed copy reach the message handlers", async () => {
		jest.mocked(getAuditMedia).mockRejectedValue(new Error("database down"));
		const client = createMockClient();
		const debug = jest.spyOn(client.logger, "debug");

		startCopy(client, posted() as never);
		await new Promise((resolve) => setImmediate(resolve));

		expect(debug).toHaveBeenCalledWith(expect.anything(), "[AUDIT_MEDIA] Could not copy a file.");
	});
});

describe("an ignored channel", () => {
	/** Nothing from it is logged, so nothing from it is downloaded and held either. */
	it("has nothing copied", async () => {
		jest.mocked(getAuditMedia).mockResolvedValue(ON);
		jest.mocked(getAuditIgnored).mockResolvedValueOnce(["c1"]);
		const guild = { id: "g1", premiumTier: GuildPremiumTier.None, channels: { cache: new Map() } };

		await copyMessageMedia(createMockClient(), posted({ guild }) as never);

		expect(fetched).not.toHaveBeenCalled();
	});
});

describe("the settings", () => {
	it("reads what the dashboard and the panel show", async () => {
		jest.mocked(getAuditMedia).mockResolvedValueOnce(null).mockResolvedValueOnce(ON);
		const client = createMockClient();
		const guild = { id: "g1", premiumTier: GuildPremiumTier.Tier3 } as never;

		expect(await readAuditMedia(client, guild)).toEqual({
			available: false,
			media: AUDIT_MEDIA_DEFAULTS,
			uploadMb: 100,
			hostAllows: true,
		});
		expect((await readAuditMedia(client, guild)).media).toEqual(ON);
	});

	/** Turning copies off keeps nothing in memory for that server. */
	it("drops held copies when copies are turned off", async () => {
		const client = createMockClient();
		client.auditMedia.hold("m1", {
			guildId: "g1",
			authorId: "u1",
			adultOnly: false,
			files: [{ attachmentId: "a", name: "a.png", data: Buffer.alloc(1), spoiler: false }],
			expiresAt: Date.now() + 60_000,
		});
		jest.mocked(setAuditMedia).mockResolvedValueOnce(ON);
		await applyAuditMedia(client, "g1", ON);
		expect(client.auditMedia.bytes).toBe(1);

		jest.mocked(setAuditMedia).mockResolvedValueOnce(AUDIT_MEDIA_DEFAULTS);
		await applyAuditMedia(client, "g1", AUDIT_MEDIA_DEFAULTS);
		expect(client.auditMedia.bytes).toBe(0);
	});
});
