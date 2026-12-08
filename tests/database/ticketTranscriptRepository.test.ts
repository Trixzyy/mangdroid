import { gzipSync } from "node:zlib";
import { mongo } from "mongoose";
import { describeWithMongo } from "../helpers/mongo";
import {
	asBuffer,
	deleteTranscript,
	findTranscriptByHash,
	findTranscriptById,
	findTranscriptImage,
	listTranscripts,
	saveTranscript,
} from "@database/repositories/ticketTranscriptRepository";
import { pageFor } from "@lib/tickets/transcript.util";

const GUILD = "900000000000000001";
const DAY = 86_400_000;

function transcript(overrides: Record<string, unknown> = {}) {
	return {
		guildId: GUILD,
		ticketId: "0007",
		tokenHash: "f".repeat(64),
		ownerId: "100000000000000001",
		ownerName: "sam",
		memberIds: [],
		roleIds: [],
		handlerRoleId: "300000000000000003",
		closedById: "100000000000000002",
		closedByName: "kit",
		closedAt: new Date(),
		page: gzipSync("<p>hello</p>"),
		bytes: 10,
		imagesKept: 1,
		expiresAt: new Date(Date.now() + DAY),
		...overrides,
	};
}

/** A lean read hands a stored Buffer back as BSON's Binary, and zlib refused it: every hosted transcript failed to open. */
it("turns BSON's Binary back into a Buffer", () => {
	const bytes = Buffer.from([1, 2, 3]);
	expect(asBuffer(new mongo.Binary(bytes))).toEqual(bytes);
	expect(asBuffer(bytes)).toBe(bytes);
	expect(() => asBuffer("text")).toThrow(TypeError);
});

describeWithMongo("ticketTranscriptRepository", () => {
	it("reads a stored page and its image back as bytes that open", async () => {
		const id = await saveTranscript(transcript(), [{ index: 0, contentType: "image/png", data: Buffer.from([9, 8]) }]);

		const byHash = await findTranscriptByHash("f".repeat(64));
		expect(pageFor(byHash ?? { page: Buffer.alloc(0) }, "/m/")).toBe("<p>hello</p>");
		expect((await findTranscriptById(id.toString()))?.ticketId).toBe("0007");
		expect((await findTranscriptImage(id, 0))?.data).toEqual(Buffer.from([9, 8]));
	});

	it("hides an expired transcript before MongoDB's sweep reaches it", async () => {
		await saveTranscript(transcript({ expiresAt: new Date(Date.now() - 1_000) }), []);
		expect(await findTranscriptByHash("f".repeat(64))).toBeNull();
	});

	it("lists and searches one server's transcripts, and deletes one with its images", async () => {
		const id = await saveTranscript(transcript(), [{ index: 0, contentType: "image/png", data: Buffer.from([1]) }]);
		await saveTranscript(transcript({ tokenHash: "e".repeat(64), guildId: "900000000000000002" }), []);

		expect((await listTranscripts(GUILD, "SAM", 1, 25)).total).toBe(1);
		expect((await listTranscripts(GUILD, "nobody", 1, 25)).total).toBe(0);
		expect(await deleteTranscript("900000000000000002", id.toString())).toBeNull();
		expect((await deleteTranscript(GUILD, id.toString()))?.ticketId).toBe("0007");
		expect(await findTranscriptImage(id, 0)).toBeNull();
	});
});
