import { model, Schema } from "mongoose";

export interface TicketSetupRecord {
	guildId: string;
	/** Absent on a record saved before turning tickets off kept it, and then on. */
	enabled?: boolean;
	channelId: string;
	categoryId: string;
	transcriptChannelId: string;
	handlerRoleId: string;
	everyoneRoleId: string;
	description: string;
	buttonLabel: string;
	buttonEmoji: string;
	messageId: string | null;
	/** The transcript settings were added later, so a record written before them has none of these. */
	transcriptMode?: "hosted" | "file" | "both";
	keepDays?: number;
	copyImages?: boolean;
	openerCanView?: boolean;
	membersCanView?: boolean;
	dmOpener?: boolean;
	createdAt: Date;
	updatedAt: Date;
}

const ticketSetupSchema = new Schema<TicketSetupRecord>(
	{
		guildId: { type: String, required: true, unique: true },
		enabled: { type: Boolean, default: true },
		channelId: { type: String, required: true },
		categoryId: { type: String, required: true },
		transcriptChannelId: { type: String, required: true },
		handlerRoleId: { type: String, required: true },
		everyoneRoleId: { type: String, required: true },
		description: { type: String, required: true, default: "Click the button below to open a ticket." },
		buttonLabel: { type: String, required: true, default: "Create ticket" },
		buttonEmoji: { type: String, required: true, default: "🎫" },
		messageId: { type: String, default: null },
		transcriptMode: { type: String, enum: ["hosted", "file", "both"] },
		keepDays: { type: Number },
		copyImages: { type: Boolean },
		openerCanView: { type: Boolean },
		membersCanView: { type: Boolean },
		dmOpener: { type: Boolean },
	},
	{ timestamps: true },
);

export const TicketSetup = model<TicketSetupRecord>("TicketSetup", ticketSetupSchema);

export interface TicketRecord {
	guildId: string;
	ownerId: string;
	memberIds: string[];
	/** Roles added to the ticket; missing on tickets opened before roles could be added. */
	roleIds?: string[];
	ticketId: string;
	channelId: string;
	isLocked: boolean;
	isClaimed: boolean;
	claimedById: string | null;
	createdAt: Date;
	updatedAt: Date;
}

const ticketSchema = new Schema<TicketRecord>(
	{
		guildId: { type: String, required: true },
		ownerId: { type: String, required: true },
		memberIds: { type: [String], required: true, default: [] },
		roleIds: { type: [String], default: undefined },
		ticketId: { type: String, required: true },
		channelId: { type: String, required: true, unique: true },
		isLocked: { type: Boolean, required: true, default: false },
		isClaimed: { type: Boolean, required: true, default: false },
		claimedById: { type: String, default: null },
	},
	{ timestamps: true },
);

ticketSchema.index({ guildId: 1, ownerId: 1 });
ticketSchema.index({ guildId: 1, ticketId: 1 }, { unique: true });

export const Ticket = model<TicketRecord>("Ticket", ticketSchema);
