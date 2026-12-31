import { type TestifyClient } from "@core/client";
import { AUDIT_EVENTS, entryFiles, writeAuditLog } from "@lib/moderation/auditLog.util";
import { type HeldMessage } from "@lib/moderation/mediaCache.util";
import { createMockClient, createMockGuild } from "@tests/helpers/mocks";

jest.mock("@database/repositories/auditLogRepository", () => ({ getAuditLogConfig: jest.fn() }));

const { getAuditLogConfig } = jest.requireMock("@database/repositories/auditLogRepository");

type SendMock = jest.Mock<Promise<unknown>, [{ embeds: { toJSON(): Record<string, unknown> }[] }]>;

function clientWith(send: SendMock, channel: Record<string, unknown> | null = null): TestifyClient {
	return createMockClient({
		logger: { warn: jest.fn() },
		channels: {
			fetch: jest.fn(() =>
				Promise.resolve(channel ?? { isTextBased: () => true, isThread: () => false, isSendable: () => true, send }),
			),
		},
	} as never);
}

const entry = { event: "messageDelete", title: "Message deleted" } as const;

describe("AUDIT_EVENTS", () => {
	/** The list feeds a Discord choice list, which caps at 25. */
	it("fits in a Discord choice list", () => {
		expect(AUDIT_EVENTS.length).toBeLessThanOrEqual(25);
	});
});

describe("writeAuditLog", () => {
	it("passes description, fields and thumbnail through when given", async () => {
		const send: SendMock = jest.fn((_payload) => Promise.resolve({}));
		getAuditLogConfig.mockResolvedValue({ channelId: "1", enabledLogs: ["all"] });

		await writeAuditLog(clientWith(send), createMockGuild(), {
			...entry,
			description: "the body",
			fields: [{ name: "Author", value: "alice" }],
			thumbnail: "https://cdn.discord/x.png",
		});

		const rendered = JSON.stringify(send.mock.calls[0]?.[0].embeds[0]?.toJSON());

		expect(rendered).toContain("the body");
		expect(rendered).toContain("alice");
		expect(rendered).toContain("x.png");
	});

	it("skips a channel it cannot send to", async () => {
		const send: SendMock = jest.fn();
		getAuditLogConfig.mockResolvedValue({ channelId: "1", enabledLogs: ["all"] });

		await writeAuditLog(
			clientWith(send, { isTextBased: () => true, isThread: () => false, isSendable: () => false, send }),
			createMockGuild(),
			entry,
		);

		expect(send).not.toHaveBeenCalled();
	});

	it("leaves out an entry from an ignored channel, and still logs the rest", async () => {
		const send: SendMock = jest.fn((_payload) => Promise.resolve({}));
		const ignored = "400000000000000001";
		getAuditLogConfig.mockResolvedValue({ channelId: "1", enabledLogs: ["all"], ignoredChannelIds: [ignored] });
		const guild = { id: "9", channels: { cache: new Map() } } as never;

		await writeAuditLog(clientWith(send), guild, { ...entry, channelIds: [ignored] });
		expect(send).not.toHaveBeenCalled();

		await writeAuditLog(clientWith(send), guild, { ...entry, channelIds: ["400000000000000002"] });
		await writeAuditLog(clientWith(send), guild, { ...entry, event: "banAdd" });
		expect(send).toHaveBeenCalledTimes(2);
	});

	/** Audit logging is a side effect; it must never take the originating action down. */
	it("warns rather than throwing when the lookup fails", async () => {
		getAuditLogConfig.mockRejectedValue(new Error("mongo down"));
		const client = clientWith(jest.fn() as SendMock);

		await expect(writeAuditLog(client, createMockGuild(), entry)).resolves.toBeUndefined();
		expect(client.logger.warn).toHaveBeenCalled();
	});
});

describe("re-posted copies", () => {
	const copy = (adultOnly: boolean, count = 1): HeldMessage => ({
		guildId: "1",
		authorId: "2",
		adultOnly,
		files: Array.from({ length: count }, (_, index) => ({
			attachmentId: String(index),
			name: `${String(index)}.png`,
			data: Buffer.from("x"),
			spoiler: index === 0,
		})),
		expiresAt: 0,
	});

	/** A spoiler stays one when re-posted, which Discord reads from the file's name. */
	it("re-posts copies with the entry, a spoiler still marked as one, ten at most", () => {
		const { files, heldBack } = entryFiles(
			{ files: [{ name: "own.txt", data: Buffer.from("t") }], media: copy(false, 12) },
			false,
		);

		expect(heldBack).toBeNull();
		expect(files).toHaveLength(10);
		expect(files.map((file) => file.name).slice(0, 3)).toEqual(["own.txt", "SPOILER_0.png", "1.png"]);
	});

	/** Media from an age-restricted channel never lands in a log channel that is not one. */
	it("holds back copies from an age-restricted channel unless the log is age-restricted too", () => {
		expect(entryFiles({ media: copy(true) }, false)).toMatchObject({
			files: [],
			heldBack: { name: "Copies held back" },
		});
		expect(entryFiles({ media: copy(true) }, true).files).toHaveLength(1);
		expect(entryFiles({ media: null }, false)).toEqual({ files: [], heldBack: null });
	});

	it("sends the copies and the held-back note with the entry", async () => {
		const send = jest.fn((_payload: unknown) => Promise.resolve({}));
		getAuditLogConfig.mockResolvedValue({ channelId: "1", enabledLogs: ["all"] });
		const channel = { isTextBased: () => true, isThread: () => false, isSendable: () => true, nsfw: false, send };

		await writeAuditLog(clientWith(send as never, channel), createMockGuild(), { ...entry, media: copy(false) });
		await writeAuditLog(clientWith(send as never, channel), createMockGuild(), { ...entry, media: copy(true) });

		expect(send.mock.calls[0]?.[0]).toMatchObject({ files: [{ name: "SPOILER_0.png" }] });
		expect(send.mock.calls[1]?.[0]).not.toHaveProperty("files");
		expect(JSON.stringify(send.mock.calls[1])).toContain("Copies held back");
	});
});
