import { Collection } from "discord.js";
import deleted from "@events/logging/messageAudit.event";
import bulk from "@events/logging/messageBulkAudit.event";
import edited from "@events/logging/messageUpdateAudit.event";
import { findBulkDeleter, writeAuditLog } from "@lib/moderation";
import { createMockClient, createMockUser } from "@tests/helpers/mocks";

jest.mock("@lib/moderation", () => ({
	...jest.requireActual<object>("@lib/moderation/messageMedia.util"),
	writeAuditLog: jest.fn(),
	findBulkDeleter: jest.fn(),
}));

const written = jest.mocked(writeAuditLog);

function list<T>(items: T[]): { map: <U>(fn: (item: T) => U) => U[]; size: number } {
	return { map: (fn) => items.map(fn), size: items.length };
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

function message(content: string | null, attachments: object[] = []): never {
	return {
		id: "100",
		partial: content === null,
		guild: { id: "1" },
		author: createMockUser(),
		channelId: "2",
		content,
		attachments: list(attachments),
		messageSnapshots: new Collection(),
		stickers: list([]),
		embeds: [],
	} as never;
}

function fieldValues(call = 0): string[] {
	return (written.mock.calls[call]?.[2]?.fields ?? []).map((field) => field.value);
}

beforeEach(() => jest.clearAllMocks());

/** Discord refuses a field with no text, so a deleted or edited picture-only message was never logged. */
describe("the message audit entries", () => {
	it("gives a deleted message with no text, or none cached, a field Discord accepts", async () => {
		await deleted.run(createMockClient(), message(""));
		await deleted.run(createMockClient(), message(null));

		expect(written.mock.calls[0]?.[2]?.channelIds).toEqual(["2"]);
		expect(fieldValues()).toContain("*No text.*");
		expect(fieldValues().every((value) => value !== "")).toBe(true);
		expect(fieldValues(1).join()).toContain("Not cached: it was sent before the bot last started");
	});

	/** The brief: a deleted picture used to read only "No text", as if nothing had been posted. */
	it("lists what a deleted message held besides its text", async () => {
		await deleted.run(createMockClient(), message("", [picture("a")]));

		expect(written.mock.calls[0]?.[2]?.fields?.map((field) => field.name)).toContain("Attachments");
		expect(fieldValues().join()).toContain("`a.png` · Image");
	});

	it("gives an edit that added text to a picture a Before that is not empty", async () => {
		await edited.run(createMockClient(), message(""), message("now with words"));

		expect(fieldValues()).toEqual(expect.arrayContaining(["*No text.*", "now with words"]));
	});

	/** An edit that only took a file away left the text alone, and was skipped as no change. */
	it("logs an edit that only removed an attachment, and skips one that changed nothing", async () => {
		await edited.run(
			createMockClient(),
			message("same", [picture("a"), picture("b")]),
			message("same", [picture("b")]),
		);
		await edited.run(createMockClient(), message("same", [picture("a")]), message("same", [picture("a")]));

		expect(written).toHaveBeenCalledTimes(1);
		expect(written.mock.calls[0]?.[2]?.title).toBe("Attachment removed");
		expect(fieldValues()).toEqual(expect.arrayContaining([expect.stringContaining("`a.png`")]));
	});
});

describe("re-posting copies", () => {
	const copy = (id: string) => ({ attachmentId: id, name: `${id}.png`, data: Buffer.from(id), spoiler: false });

	it("hands a deleted message's copies to the log, and an edit only the files it removed", async () => {
		const client = createMockClient();
		client.auditMedia.hold("100", {
			guildId: "1",
			authorId: "2",
			adultOnly: false,
			files: [copy("a"), copy("b")],
			expiresAt: Date.now() + 60_000,
		});
		await edited.run(client, message("same", [picture("a"), picture("b")]), message("same", [picture("b")]));
		await deleted.run(client, message("same", [picture("b")]));

		expect(written.mock.calls[0]?.[2]?.media?.files.map((file) => file.name)).toEqual(["a.png"]);
		expect(written.mock.calls[1]?.[2]?.media?.files.map((file) => file.name)).toEqual(["b.png"]);
	});
});

describe("the bulk delete entry", () => {
	it("sends a count, who deleted them and the messages as a file", async () => {
		jest.mocked(findBulkDeleter).mockResolvedValue({ kind: "known", userId: "9" });
		const messages = new Map([
			["200", { ...(message("gone") as object), id: "200" }],
			["201", { id: "201", partial: true }],
		]);
		const channel = { id: "2", name: "general", guild: { id: "1" } };

		await bulk.run(createMockClient(), messages as never, channel as never);

		const entry = written.mock.calls[0]?.[2];
		expect(entry?.event).toBe("messageBulkDelete");
		expect(fieldValues()).toEqual(["<#2>", "2 (1 cached)", "<@9>"]);
		const text = entry?.files?.[0]?.data.toString("utf8") ?? "";
		expect(entry?.files?.[0]?.name).toBe("deleted-messages-2.txt");
		expect(text).toContain("2 messages, 1 not cached.");
		expect(text).toContain("gone");
		expect(text).toContain("Not cached (message 201)");
	});

	it("ignores a bulk delete outside a server", async () => {
		await bulk.run(createMockClient(), new Map() as never, { id: "3" } as never);

		expect(written).not.toHaveBeenCalled();
	});
});
