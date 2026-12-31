import { model, Schema } from "mongoose";
import { bookFields, type Bookkeeping, indexBook } from "@database/models/moneyBook.schema";

export type LotteryFrequency = "hourly" | "daily" | "weekly";

interface LotteryEntry {
	userId: string;
	userTag: string;
	tickets: number;
	enteredAt: Date;
}

export interface LotteryWinner {
	userId: string;
	userTag: string;
	prizeAmount: number;
}

export interface LotteryDraw {
	drawTime: Date;
	totalPrizePool: number;
	totalTickets: number;
	winners: LotteryWinner[];
}

export interface LotteryRecord extends Bookkeeping {
	guildId: string;
	/** Which lottery this is: a new one set up after a deletion has another, and editing one keeps it. Older records have none. */
	generation?: string;
	isActive: boolean;
	isFrozen: boolean;
	entryFee: number;
	prizePool: number;
	basePrizePool: number;
	maxWinners: number;
	frequency: LotteryFrequency;
	nextDrawTime: Date;
	announcementChannelId: string;
	createdBy: string;
	lastModifiedBy: string;
	entries: LotteryEntry[];
	history: LotteryDraw[];
	/** The draw that was claimed and not recorded yet; only the one that claimed it last may record it. */
	drawing?: string;
	/** Set once it was deleted, until its last totals are written and the record goes. */
	closing?: boolean;
	createdAt: Date;
	updatedAt: Date;
}

const entrySchema = new Schema<LotteryEntry>(
	{
		userId: { type: String, required: true },
		userTag: { type: String, required: true },
		tickets: { type: Number, required: true, default: 1 },
		enteredAt: { type: Date, required: true, default: Date.now },
	},
	{ _id: false },
);

const winnerSchema = new Schema<LotteryWinner>(
	{
		userId: { type: String, required: true },
		userTag: { type: String, required: true },
		prizeAmount: { type: Number, required: true },
	},
	{ _id: false },
);

const drawSchema = new Schema<LotteryDraw>(
	{
		drawTime: { type: Date, required: true },
		totalPrizePool: { type: Number, required: true },
		totalTickets: { type: Number, required: true },
		winners: { type: [winnerSchema], required: true, default: [] },
	},
	{ _id: false },
);

const lotterySchema = new Schema<LotteryRecord>(
	{
		guildId: { type: String, required: true, unique: true },
		generation: { type: String },
		isActive: { type: Boolean, required: true, default: true },
		isFrozen: { type: Boolean, required: true, default: false },
		entryFee: { type: Number, required: true },
		prizePool: { type: Number, required: true, default: 0 },
		basePrizePool: { type: Number, required: true, default: 0 },
		maxWinners: { type: Number, required: true, default: 1 },
		frequency: { type: String, required: true, enum: ["hourly", "daily", "weekly"], default: "weekly" },
		nextDrawTime: { type: Date, required: true },
		announcementChannelId: { type: String, required: true },
		createdBy: { type: String, required: true },
		lastModifiedBy: { type: String, required: true },
		entries: { type: [entrySchema], required: true, default: [] },
		history: { type: [drawSchema], required: true, default: [] },
		drawing: { type: String },
		closing: { type: Boolean },
		...bookFields(),
	},
	{ timestamps: true },
);

lotterySchema.index({ isActive: 1, isFrozen: 1, nextDrawTime: 1 });

indexBook(lotterySchema);

export const Lottery = model<LotteryRecord>("Lottery", lotterySchema);
