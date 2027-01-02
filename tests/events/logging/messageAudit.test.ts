import { Collection } from "discord.js";
import deleted from "@events/logging/messageAudit.event";
import bulk from "@events/logging/messageBulkAudit.event";
import edited from "@events/logging/messageUpdateAudit.event";
import { writeAuditLog } from "@lib/moderation";
import { type AuditEntry } from "@lib/moderation/auditPost.util";
import { createMockClient, createMockMessage, createMockUser } from "@tests/helpers/mocks";

jest.mock("@lib/moderation", () => ({
	...jest.requireActual<object>("@lib/moderation/messageMedia.util"),
	...jest.requireActual<object>("@lib/moderation/auditMessages.util"),
	writeAuditLog: jest.fn(() => Promise.resolve()),
}));

const written = jest.mocked(writeAuditLog);
const entryAt = (call = 0): AuditEntry | null | undefined => written.mock.calls[call]?.[2];

function saidIn(call = 0): string {
	const entry = entryAt(call);
	return JSON.stringify([entry?.lines, entry?.quotes]);
}

function picture(id: string): object {
	return {
		id,
		name: `${id}.png`,
		contentType: "image/png",
		size: 1_024,
		width: 10,
		height: 10,
		duration: null,
		spoiler: false,
	};
}

const keyed = (items: { id: string }[]) => new Collection(items.map((item) => [item.id, item]));

function message(content: string | null, attachments: object[] = [], more: object = {}): never {
	return {
		id: "100000000000000100",
		partial: content === null,
		guild: { id: "1" },
		author: createMockUser(),
		channelId: "2",
		content,
		attachments: keyed(attachments as { id: string }[]),
		messageSnapshots: new Collection(),
		stickers: keyed([]),
		embeds: [],
		reference: null,
		poll: null,
		mentions: { repliedUser: null },
		editedTimestamp: null,
		...more,
	} as never;
}

beforeEach(() => jest.clearAllMocks());

/** The bot's own panels are edited on every press, and a log of a log would never end. */
it("logs what people wrote, and nothing of a bot's or of a direct message", async () => {
	const client = createMockClient();
	const bot = { author: createMockUser({ bot: true }) };
	const pairs = [
		[message("a", [], bot), message("b", [], bot)],
		[createMockMessage({ inGuild: false }), createMockMessage({ inGuild: false })],
		[message("a"), message("b")],
	];

	for (const [before, after] of pairs) {
		await deleted.run(client, before as never);
		await edited.run(client, before as never, after as never);
	}

	expect(written.mock.calls.map(([, , entry]) => entry?.event)).toEqual(["messageDelete", "messageUpdate"]);
});

/** Every private prefix command left a "Message deleted" post behind it, though nobody had deleted anything. */
it("leaves out a command the bot tidied away itself, and logs the next message deleted", async () => {
	const client = createMockClient();
	client.tidied.add("100000000000000100");

	await deleted.run(client, message("t?balance"));
	expect(written).not.toHaveBeenCalled();
	expect(client.tidied.size).toBe(0);

	await deleted.run(client, message("hello", [], { id: "100000000000000101" }));
	expect(written).toHaveBeenCalledTimes(1);
});

/** Discord refuses a field with no text, so a deleted or edited picture-only message was never logged. */
describe("the message audit entries", () => {
	it("says when a deleted message was not cached, and names its channel for the ignored ones", async () => {
		await deleted.run(createMockClient(), message(null));

		expect(entryAt()?.channelIds).toEqual(["2"]);
		expect(saidIn()).toContain("I had not seen it");
	});

	/** A deleted picture used to read only "No text", as if nothing had been posted. */
	it("lists what a deleted message held besides its text", async () => {
		await deleted.run(createMockClient(), message("", [picture("a")]));

		expect(entryAt()?.lines.map(({ label }) => label)).toContain("Attachments");
		expect(saidIn()).toContain("`a.png` · Image");
	});

	/** An edit that only took a file away left the text alone, and was skipped as no change. */
	it("logs an edit that only removed an attachment, and skips one that changed nothing", async () => {
		const client = createMockClient();
		await edited.run(client, message("same", [picture("a"), picture("b")]), message("same", [picture("b")]));
		await edited.run(client, message("same", [picture("a")]), message("same", [picture("a")]));

		expect(entryAt()?.title).toBe("Attachment removed");
		expect(saidIn()).toContain("`a.png`");
		expect(entryAt(1)).toBeNull();
	});
});

describe("re-posting copies", () => {
	const copy = (id: string) => ({ attachmentId: id, name: `${id}.png`, data: Buffer.from(id), spoiler: false });

	it("hands a deleted message's copies to the log, and an edit only the files it removed", async () => {
		const client = createMockClient();
		client.auditMedia.hold("100000000000000100", {
			guildId: "1",
			authorId: "2",
			adultOnly: false,
			files: [copy("a"), copy("b")],
			expiresAt: Date.now() + 60_000,
		});
		await edited.run(client, message("same", [picture("a"), picture("b")]), message("same", [picture("b")]));
		await deleted.run(client, message("same", [picture("b")]));

		expect(entryAt(0)?.media?.files.map((file) => file.name)).toEqual(["a.png"]);
		expect(entryAt(1)?.media?.files.map((file) => file.name)).toEqual(["b.png"]);
	});
});

describe("the bulk delete entry", () => {
	it("sends a count, who wrote them and the messages as a file", async () => {
		const seen = message("gone", [], { id: "100000000000000200" });
		const unseen = { id: "100000000000000201", partial: true, author: null };
		const messages = new Collection<string, unknown>([
			["100000000000000200", seen],
			["100000000000000201", unseen],
		]);
		const channel = { id: "2", name: "general", guild: { id: "1" } };

		await bulk.run(createMockClient(), messages as never, channel as never);

		const entry = entryAt();
		expect(entry).toMatchObject({ event: "messageBulkDelete", channelIds: ["2"], source: { targetId: "2" } });
		expect(saidIn()).toContain("1 I had not seen");
		const text = entry?.files?.[0]?.data.toString("utf8") ?? "";
		expect(entry?.files?.[0]?.name).toBe("deleted-messages-2.txt");
		expect(text).toContain("2 messages, 1 not cached.");
		expect(text).toContain("gone");
		expect(text).toContain("Not cached (message 100000000000000201)");
	});

	it("ignores a bulk delete outside a server", async () => {
		await bulk.run(createMockClient(), new Map() as never, { id: "3" } as never);

		expect(written).not.toHaveBeenCalled();
	});
});
