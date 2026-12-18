import { Types } from "mongoose";
import { shownDirectMessage } from "@database/repositories/profileRepository";

const AUTHOR = "100000000000000003";

describe("a stored direct message, as the DM log's Back button reads it", () => {
	const _id = new Types.ObjectId();

	it("keeps a message the bot records now as it is", () => {
		const createdAt = new Date("2026-12-01T09:00:00.000Z");

		expect(
			shownDirectMessage({ _id, authorId: AUTHOR, content: "hi", attachmentUrls: ["https://a"], createdAt }),
		).toEqual({ authorId: AUTHOR, content: "hi", attachmentUrls: ["https://a"], createdAt });
	});

	/** An older bot wrote `timestamp` and no attachment list, and drawing the post threw on the missing list. */
	it("reads an older record's timestamp as when it was sent, and fills in what it never wrote", () => {
		const timestamp = new Date("2025-06-01T12:00:00.000Z");

		expect(shownDirectMessage({ _id, authorId: AUTHOR, timestamp })).toEqual({
			authorId: AUTHOR,
			content: "",
			attachmentUrls: [],
			createdAt: timestamp,
		});
	});

	it("takes the time from the id when a record has no date it can use", () => {
		expect(shownDirectMessage({ _id, authorId: AUTHOR, timestamp: "yesterday" }).createdAt).toEqual(_id.getTimestamp());
	});
});
