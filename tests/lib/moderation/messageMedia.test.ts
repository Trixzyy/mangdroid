import { AuditLogEvent, Collection, PermissionFlagsBits } from "discord.js";
import {
	attachmentKind,
	bulkExport,
	deleterText,
	describeAttachment,
	findBulkDeleter,
	gifLinks,
	listField,
	type LoggedAttachment,
	type LoggedMessage,
	loggedMessage,
	mediaFields,
	NOT_CACHED,
	removedAttachments,
	shownContent,
} from "@lib/moderation/messageMedia.util";

function file(overrides: Partial<LoggedAttachment> = {}): LoggedAttachment {
	return {
		id: "1",
		name: "cat.png",
		contentType: "image/png",
		size: 2_048,
		width: 800,
		height: 600,
		duration: null,
		spoiler: false,
		...overrides,
	};
}

function message(overrides: Partial<LoggedMessage> = {}): LoggedMessage {
	return { content: "", attachments: [], stickers: [], embeds: [], ...overrides };
}

describe("what a log says about a message's media", () => {
	it("tells each kind of attachment apart", () => {
		const kinds = [
			file({ duration: 14, contentType: "audio/ogg", name: "voice-message.ogg" }),
			file({ contentType: "image/gif", name: "a.gif" }),
			file({ contentType: null, name: "b.GIF" }),
			file(),
			file({ contentType: "video/mp4" }),
			file({ contentType: "audio/mpeg" }),
			file({ contentType: null, name: "notes.txt" }),
		].map(attachmentKind);

		expect(kinds).toEqual(["voice", "gif", "gif", "image", "video", "audio", "file"]);
	});

	/** The brief: a voice message logs how long it was, and a spoiler stays marked as one. */
	it("names a file with its size and shape, and a voice message by its length", () => {
		expect(describeAttachment(file({ spoiler: true }))).toBe("`cat.png` · Image · 2.0 KB · 800×600 · spoiler");
		expect(describeAttachment(file({ duration: 74.4, width: null, height: null, size: 30_000 }))).toBe(
			"Voice message · 1:14 · 29.3 KB",
		);
		expect(describeAttachment(file({ name: "a`b.png" }))).toContain("`a'b.png`");
	});

	it("keeps a list inside Discord's field limit and says how many it left out", () => {
		const lines = Array.from({ length: 60 }, (_, index) => `line ${String(index)} ${"x".repeat(30)}`);
		const value = listField(lines);

		expect(value.length).toBeLessThanOrEqual(1_024);
		expect(value).toMatch(/…and \d+ more$/u);
		expect(listField(["one", "two"])).toBe("one\ntwo");
	});

	it("finds Tenor and Giphy links in the text and in GIF embeds, once each", () => {
		const links = gifLinks({
			content: "lol https://tenor.com/view/cat-123 and https://media.giphy.com/media/x/giphy.gif https://example.com",
			embeds: [{ url: "https://tenor.com/view/cat-123", title: null, data: { type: "gifv" } }],
		});

		expect(links).toEqual(["https://tenor.com/view/cat-123", "https://media.giphy.com/media/x/giphy.gif"]);
	});

	it("lists attachments, stickers, GIFs and other embeds, and nothing for a plain message", () => {
		const fields = mediaFields(
			message({
				content: "https://tenor.com/view/dance-1",
				attachments: [file()],
				stickers: [{ name: "Wave", url: "https://media.discordapp.net/stickers/9.png" }],
				embeds: [
					{ url: "https://tenor.com/view/dance-1", title: null, data: { type: "gifv" } },
					{ url: "https://example.com", title: "A page", data: { type: "article" } },
					{ url: null, title: null, data: { type: "rich" } },
				],
			}),
		);

		expect(fields.map((field) => field.name)).toEqual(["Attachments", "Stickers", "GIFs", "Embeds"]);
		expect(fields[1]?.value).toBe("[Wave](https://media.discordapp.net/stickers/9.png)");
		expect(fields[3]?.value).toBe("A page: <https://example.com>\nEmbed");
		expect(mediaFields(message({ content: "hello" }))).toEqual([]);
	});

	it("finds the attachments an edit took away by id", () => {
		const removed = removedAttachments([file({ id: "1" }), file({ id: "2" })], [file({ id: "2" })]);

		expect(removed.map((attachment) => attachment.id)).toEqual(["1"]);
	});

	/** "Not cached" used to read as a fault; it now says why Discord sent nothing. */
	it("says why a message was not cached, and never leaves a field empty", () => {
		expect(shownContent(null, 10)).toBe(NOT_CACHED);
		expect(shownContent("", 10)).toBe("*No text.*");
		expect(shownContent("a".repeat(20), 10).length).toBeLessThanOrEqual(10);
	});

	it("reads a discord.js message, and treats a partial one as holding no text", () => {
		const collection = <T>(items: T[]): { map: <U>(fn: (item: T) => U) => U[] } => ({
			map: (fn) => items.map(fn),
		});
		const read = loggedMessage({
			partial: false,
			content: "hi",
			attachments: collection([file()]),
			messageSnapshots: new Collection(),
			stickers: collection([{ name: "Wave", url: "u" }]),
			embeds: [{ url: null, title: "T", data: { type: "rich" } }],
		} as never);

		expect(read).toEqual({
			content: "hi",
			attachments: [file()],
			stickers: [{ name: "Wave", url: "u" }],
			embeds: [{ url: null, title: "T", data: { type: "rich" } }],
		});
		expect(
			loggedMessage({
				partial: true,
				content: null,
				attachments: collection([]),
				stickers: collection([]),
				embeds: [],
			} as never).content,
		).toBeNull();
	});
});

describe("the bulk delete export", () => {
	it("lists every message oldest first, and the ones the bot never had by id", () => {
		const text = bulkExport(
			"general",
			[
				{
					id: "2",
					at: Date.UTC(2026, 11, 7, 12, 0, 5),
					author: { id: "10", username: "ana", bot: false },
					message: message({
						content: "hello https://tenor.com/view/a-1",
						attachments: [file()],
						stickers: [{ name: "Wave", url: "u" }],
						embeds: [{ url: "https://giphy.com/gifs/b", title: null, data: { type: "gifv" } }],
					}),
				},
				{ id: "1", at: Date.UTC(2026, 11, 7, 12, 0, 0), author: null, message: null },
				{
					id: "3",
					at: Date.UTC(2026, 11, 7, 12, 0, 9),
					author: { id: "11", username: "robo", bot: true },
					message: message(),
				},
			],
			Date.UTC(2026, 11, 7, 12, 1, 0),
		);

		expect(text).toBe(
			[
				"Bulk delete in #general, 2026-12-07 12:01:00 UTC",
				"3 messages, 1 not cached.",
				"",
				"[2026-12-07 12:00:00 UTC] Not cached (message 1)",
				"",
				"[2026-12-07 12:00:05 UTC] ana (10)",
				"hello https://tenor.com/view/a-1",
				"Attachment: cat.png (2.0 KB)",
				"Sticker: Wave",
				"GIF: https://giphy.com/gifs/b",
				"",
				"[2026-12-07 12:00:09 UTC] robo (11) [bot]",
				"",
			].join("\n"),
		);
	});
});

describe("who deleted the messages", () => {
	function guild(
		canRead: boolean,
		entries: { targetId: string; executorId: string | null; createdTimestamp: number }[][],
	) {
		const fetchAuditLogs = jest.fn();
		for (const page of entries) fetchAuditLogs.mockResolvedValueOnce({ entries: { find: page.find.bind(page) } });
		return {
			fetchAuditLogs,
			members: { me: { permissions: { has: (bit: bigint) => canRead && bit === PermissionFlagsBits.ViewAuditLog } } },
		} as unknown;
	}

	it("says the bot cannot tell without View Audit Log, and asks Discord nothing", async () => {
		const target = guild(false, []) as { fetchAuditLogs: jest.Mock };

		expect(await findBulkDeleter(target as never, "5")).toEqual({ kind: "noAccess" });
		expect(target.fetchAuditLogs).not.toHaveBeenCalled();
	});

	/** Discord writes the entry a moment after the delete arrives, so the first read can miss it. */
	it("asks again once, and takes only a fresh entry for this channel", async () => {
		const now = 1_000_000;
		const target = guild(true, [
			[{ targetId: "5", executorId: "7", createdTimestamp: now - 60_000 }],
			[
				{ targetId: "6", executorId: "8", createdTimestamp: now },
				{ targetId: "5", executorId: "9", createdTimestamp: now - 1_000 },
			],
		]) as { fetchAuditLogs: jest.Mock };
		const wait = jest.fn().mockResolvedValue(undefined);

		expect(await findBulkDeleter(target as never, "5", { wait, now: () => now })).toEqual({
			kind: "known",
			userId: "9",
		});
		expect(wait).toHaveBeenCalledTimes(1);
		expect(target.fetchAuditLogs).toHaveBeenCalledWith({ type: AuditLogEvent.MessageBulkDelete, limit: 5 });
	});

	it("gives up as unknown when neither read finds it", async () => {
		const target = guild(true, [[], []]);

		expect(await findBulkDeleter(target as never, "5", { wait: () => Promise.resolve() })).toEqual({ kind: "unknown" });
		expect([
			deleterText({ kind: "known", userId: "9" }),
			deleterText({ kind: "unknown" }),
			deleterText({ kind: "noAccess" }),
		]).toEqual(["<@9>", "Unknown", "Unknown (the bot needs View Audit Log to tell)"]);
	});
});
