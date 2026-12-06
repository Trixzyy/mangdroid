import { type Types } from "mongoose";
import {
	TicketTranscript,
	TicketTranscriptFile,
	type TicketTranscriptFileRecord,
	type TicketTranscriptRecord,
} from "@database/models/ticketTranscript.schema";

export type NewTranscript = Omit<TicketTranscriptRecord, "_id">;

export interface StoredImage {
	index: number;
	contentType: string;
	data: Buffer;
}

/** The page first, then its images; images that cannot be written leave the page showing their old links. */
export async function saveTranscript(transcript: NewTranscript, images: StoredImage[]): Promise<Types.ObjectId> {
	const created = await TicketTranscript.create(transcript);
	if (images.length > 0) {
		await TicketTranscriptFile.insertMany(
			images.map((image) => ({ ...image, transcript: created._id, expiresAt: transcript.expiresAt })),
		);
	}
	return created._id;
}

/** A lean read hands a stored Buffer back as BSON's `Binary`, which zlib and a response body both refuse. */
export function asBuffer(value: unknown): Buffer {
	if (Buffer.isBuffer(value)) return value;
	if (value instanceof Uint8Array) return Buffer.from(value);
	if (typeof value === "object" && value !== null && "buffer" in value && value.buffer instanceof Uint8Array) {
		return Buffer.from(value.buffer);
	}
	throw new TypeError("A stored transcript held something other than bytes.");
}

function withPage(record: TicketTranscriptRecord | null): TicketTranscriptRecord | null {
	return record === null ? null : { ...record, page: asBuffer(record.page) };
}

/** Read filters on the expiry too, because MongoDB's sweep runs a minute or so late. */
export async function findTranscriptByHash(tokenHash: string): Promise<TicketTranscriptRecord | null> {
	return withPage(
		await TicketTranscript.findOne({ tokenHash, expiresAt: { $gt: new Date() } })
			.lean<TicketTranscriptRecord>()
			.exec(),
	);
}

export async function findTranscriptById(id: string): Promise<TicketTranscriptRecord | null> {
	return withPage(
		await TicketTranscript.findOne({ _id: id, expiresAt: { $gt: new Date() } })
			.lean<TicketTranscriptRecord>()
			.exec(),
	);
}

export async function findTranscriptImage(
	transcript: Types.ObjectId,
	index: number,
): Promise<TicketTranscriptFileRecord | null> {
	const file = await TicketTranscriptFile.findOne({ transcript, index, expiresAt: { $gt: new Date() } })
		.lean<TicketTranscriptFileRecord>()
		.exec();
	return file === null ? null : { ...file, data: asBuffer(file.data) };
}

export type TranscriptRow = Omit<TicketTranscriptRecord, "page" | "tokenHash">;

const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Newest first; a search matches the ticket number, or the opener's or closer's name or id. */
export async function listTranscripts(
	guildId: string,
	search: string | undefined,
	page: number,
	perPage: number,
): Promise<{ rows: TranscriptRow[]; total: number }> {
	const filter: Record<string, unknown> = { guildId, expiresAt: { $gt: new Date() } };
	if (search !== undefined && search !== "") {
		const pattern = new RegExp(escapeRegex(search), "i");
		filter.$or = [
			{ ticketId: pattern },
			{ ownerName: pattern },
			{ closedByName: pattern },
			{ ownerId: search },
			{ closedById: search },
		];
	}

	const [rows, total] = await Promise.all([
		TicketTranscript.find(filter, { page: 0, tokenHash: 0 })
			.sort({ closedAt: -1 })
			.skip((page - 1) * perPage)
			.limit(perPage)
			.lean<TranscriptRow[]>()
			.exec(),
		TicketTranscript.countDocuments(filter).exec(),
	]);
	return { rows, total };
}

export async function deleteTranscript(guildId: string, id: string): Promise<TranscriptRow | null> {
	const removed = await TicketTranscript.findOneAndDelete(
		{ _id: id, guildId },
		{ projection: { page: 0, tokenHash: 0 } },
	)
		.lean<TranscriptRow>()
		.exec();
	if (removed !== null) await TicketTranscriptFile.deleteMany({ transcript: removed._id }).exec();
	return removed;
}
