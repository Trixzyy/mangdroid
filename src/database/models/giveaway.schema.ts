import { model, Schema } from "mongoose";
import { type Gift, GIVEAWAY_STATUSES, type GiveawayRequirement, type GiveawayStatus } from "@testify/shared";

/** One giveaway, from being scheduled to its winners. Who entered is in `giveawayentries`. */
export interface GiveawayRecord {
	guildId: string;
	channelId: string;
	messageId: string | null;
	prize: string;
	description: string;
	winnerCount: number;
	hostedBy: string | null;
	status: GiveawayStatus;
	startAt: Date;
	/** Null until it is posted, since its length counts from then. */
	endAt: Date | null;
	durationMs: number;
	/** Set while it is being posted, drawn or announced, so a crash part-way has it tried again. */
	claimedUntil: Date | null;
	/** How many had entered when it was drawn, which outlives the entries themselves. */
	entryCount: number | null;
	winnerIds: string[];
	/** Everybody ever drawn, so nobody is drawn again after a reroll. */
	drawnIds: string[];
	endedAt: Date | null;
	/** The winners are stored and not yet announced. */
	announcePending: boolean;
	/** Carried over from when members entered with a reaction, so those on its post count as well. */
	countsReactions: boolean;
	/** Its post is still the embed it began as, which takes a different edit the first time. */
	embedPost: boolean;
	/** What the bot hands the winners itself; null or absent when staff do. Never changes once it is made. */
	gift?: Gift | null;
	/** Winners the gift has not reached yet. */
	prizeDueIds?: string[];
	/** Winners who already have a pet, and choose whether to swap it for the one they won. */
	prizeWaitingIds?: string[];
	/** What whoever enters has to meet; absent on one from before there were any. */
	requirements?: GiveawayRequirement[];
	/** Whether any one of them is enough. */
	anyRequirement?: boolean;
	createdAt: Date;
	updatedAt: Date;
}

const giveawaySchema = new Schema<GiveawayRecord>(
	{
		guildId: { type: String, required: true },
		channelId: { type: String, required: true },
		messageId: { type: String, default: null },
		prize: { type: String, required: true },
		description: { type: String, default: "" },
		winnerCount: { type: Number, required: true, default: 1 },
		hostedBy: { type: String, default: null },
		status: { type: String, enum: GIVEAWAY_STATUSES, required: true },
		startAt: { type: Date, required: true },
		endAt: { type: Date, default: null },
		durationMs: { type: Number, required: true },
		claimedUntil: { type: Date, default: null },
		entryCount: { type: Number, default: null },
		winnerIds: { type: [String], required: true, default: [] },
		drawnIds: { type: [String], required: true, default: [] },
		endedAt: { type: Date, default: null },
		announcePending: { type: Boolean, required: true, default: false },
		countsReactions: { type: Boolean, required: true, default: false },
		embedPost: { type: Boolean, required: true, default: false },
		gift: { type: Schema.Types.Mixed, default: null },
		prizeDueIds: { type: [String], default: undefined },
		prizeWaitingIds: { type: [String], default: undefined },
		requirements: { type: [Schema.Types.Mixed], default: undefined },
		anyRequirement: { type: Boolean },
	},
	{ timestamps: true },
);

giveawaySchema.index({ guildId: 1, status: 1, startAt: -1 });
giveawaySchema.index({ status: 1, startAt: 1 });
giveawaySchema.index({ status: 1, endAt: 1 });
giveawaySchema.index({ announcePending: 1 }, { partialFilterExpression: { announcePending: true } });
giveawaySchema.index({ prizeDueIds: 1 }, { sparse: true });
giveawaySchema.index({ messageId: 1 }, { unique: true, partialFilterExpression: { messageId: { $type: "string" } } });

export const Giveaway = model<GiveawayRecord>("giveaways", giveawaySchema);

/** The lasting requirements somebody was let in under, which the draw holds them to and to no others. */
export interface EntryHeld {
	requirements: GiveawayRequirement[];
	any: boolean;
}

/** One record a person, so a crowd entering together writes to as many records and never waits on one. */
export interface GiveawayEntryRecord {
	giveawayId: string;
	guildId: string;
	userId: string;
	enteredAt: Date;
	/** Set once the giveaway is drawn. */
	expiresAt: Date | null;
	/** Absent when nothing they met can be lost. */
	held?: EntryHeld;
}

const giveawayEntrySchema = new Schema<GiveawayEntryRecord>({
	giveawayId: { type: String, required: true },
	guildId: { type: String, required: true },
	userId: { type: String, required: true },
	enteredAt: { type: Date, required: true },
	expiresAt: { type: Date, default: null },
	held: { type: Schema.Types.Mixed },
});

giveawayEntrySchema.index({ giveawayId: 1, userId: 1 }, { unique: true });
giveawayEntrySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const GiveawayEntry = model<GiveawayEntryRecord>("giveawayentries", giveawayEntrySchema);
