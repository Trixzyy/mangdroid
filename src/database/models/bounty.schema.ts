import { model, Schema } from "mongoose";
import { bookFields, type Bookkeeping, indexBook } from "@database/models/moneyBook.schema";

/** One person's share of a pot, which already left their wallet when they placed it. */
export interface BountyPoster {
	userId: string;
	amount: number;
}

/** One raider, whose stake is held from joining until the raid settles. */
export interface BountyRaider {
	userId: string;
	stake: number;
	joinedAt: Date;
}

export type RaidOutcome = "won" | "lost" | "locked" | "calledOff";

/** A raid forming or settling; the outcome, pot and posters are filled in when it is claimed. */
export interface BountyRaid {
	channelId: string;
	messageId: string | null;
	leaderId: string;
	/** Whoever is still listed holds a stake in escrow: settling takes each one off before paying them. */
	crew: BountyRaider[];
	startsAt: Date;
	outcome: RaidOutcome | null;
	odds: number | null;
	/** What is still to be paid out: the pot from when the raid was claimed, with the loot of one that won. */
	pot: number;
	/** What each raider gets of it, set once the loot is in; a win cut short before that pays stakes only. */
	share?: number | null;
	/** Posters still owed their share back, taken off one at a time as each is paid. */
	posters: BountyPoster[];
}

/** Every bounty on one member in one server, pooled into one pot. */
export interface BountyRecord extends Bookkeeping {
	guildId: string;
	targetId: string;
	pot: number;
	posters: BountyPoster[];
	/** Nothing can be added while a raid is forming or settling, so the pot a raid plays for cannot move under it. */
	status: "open" | "raiding" | "settling";
	raid: BountyRaid | null;
	lastRaidAt: Date | null;
	/** Set on one that has ended and names nobody, until the payouts still on their way have arrived. */
	closing?: boolean;
	createdAt: Date;
	updatedAt: Date;
}

const posterSchema = new Schema<BountyPoster>(
	{ userId: { type: String, required: true }, amount: { type: Number, required: true, min: 0 } },
	{ _id: false },
);

const raiderSchema = new Schema<BountyRaider>(
	{
		userId: { type: String, required: true },
		stake: { type: Number, required: true, min: 0 },
		joinedAt: { type: Date, required: true },
	},
	{ _id: false },
);

const raidSchema = new Schema<BountyRaid>(
	{
		channelId: { type: String, required: true },
		messageId: { type: String, default: null },
		leaderId: { type: String, required: true },
		crew: { type: [raiderSchema], default: [] },
		startsAt: { type: Date, required: true },
		outcome: { type: String, enum: ["won", "lost", "locked", "calledOff", null], default: null },
		odds: { type: Number, default: null },
		pot: { type: Number, default: 0 },
		share: { type: Number, default: null },
		posters: { type: [posterSchema], default: [] },
	},
	{ _id: false },
);

const bountySchema = new Schema<BountyRecord>(
	{
		guildId: { type: String, required: true },
		targetId: { type: String, required: true },
		pot: { type: Number, default: 0, min: 0 },
		posters: { type: [posterSchema], default: [] },
		status: { type: String, enum: ["open", "raiding", "settling"], default: "open" },
		raid: { type: raidSchema, default: null },
		lastRaidAt: { type: Date, default: null },
		closing: { type: Boolean },
		...bookFields(),
	},
	{ timestamps: true },
);

bountySchema.index({ guildId: 1, targetId: 1 }, { unique: true });
bountySchema.index({ guildId: 1, pot: -1 });

indexBook(bountySchema);

export const Bounty = model<BountyRecord>("bounties", bountySchema);
