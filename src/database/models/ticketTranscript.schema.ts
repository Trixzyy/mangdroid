import { model, Schema, type Types } from "mongoose";

/** A closed ticket's page, kept for the server's chosen period; found only by a hash of the link's token. */
export interface TicketTranscriptRecord {
	_id: Types.ObjectId;
	guildId: string;
	ticketId: string;
	tokenHash: string;
	ownerId: string;
	ownerName: string;
	memberIds: string[];
	roleIds: string[];
	handlerRoleId: string;
	closedById: string;
	closedByName: string;
	closedAt: Date;
	/** The rendered page, gzipped, with every copied image's address written as a placeholder. */
	page: Buffer;
	bytes: number;
	imagesKept: number;
	expiresAt: Date;
}

const ticketTranscriptSchema = new Schema<TicketTranscriptRecord>({
	guildId: { type: String, required: true },
	ticketId: { type: String, required: true },
	tokenHash: { type: String, required: true, unique: true },
	ownerId: { type: String, required: true },
	ownerName: { type: String, required: true },
	memberIds: { type: [String], default: [] },
	roleIds: { type: [String], default: [] },
	handlerRoleId: { type: String, required: true },
	closedById: { type: String, required: true },
	closedByName: { type: String, required: true },
	closedAt: { type: Date, required: true },
	page: { type: Buffer, required: true },
	bytes: { type: Number, required: true },
	imagesKept: { type: Number, required: true, default: 0 },
	expiresAt: { type: Date, required: true },
});

ticketTranscriptSchema.index({ guildId: 1, closedAt: -1 });
ticketTranscriptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const TicketTranscript = model<TicketTranscriptRecord>("tickettranscripts", ticketTranscriptSchema);

/** One image a transcript shows, copied off Discord's CDN before its link expires. */
export interface TicketTranscriptFileRecord {
	transcript: Types.ObjectId;
	index: number;
	contentType: string;
	data: Buffer;
	expiresAt: Date;
}

const ticketTranscriptFileSchema = new Schema<TicketTranscriptFileRecord>({
	transcript: { type: Schema.Types.ObjectId, required: true },
	index: { type: Number, required: true },
	contentType: { type: String, required: true },
	data: { type: Buffer, required: true },
	expiresAt: { type: Date, required: true },
});

ticketTranscriptFileSchema.index({ transcript: 1, index: 1 }, { unique: true });
ticketTranscriptFileSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const TicketTranscriptFile = model<TicketTranscriptFileRecord>(
	"tickettranscriptfiles",
	ticketTranscriptFileSchema,
);
