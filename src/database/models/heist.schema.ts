import { model, Schema } from "mongoose";
import { bookFields, type Bookkeeping, indexBook } from "@database/models/moneyBook.schema";

/** One crew member, whose stake already left their wallet when they joined. */
export interface HeistMember {
	userId: string;
	joinedAt: Date;
}

/** Gear bought for the crew: who paid, and what is held from them until the pot, and so the price, is known. */
export interface HeistGear {
	userId: string;
	held: number;
}

/** The heist a server is forming or playing; at most one per server, and gone once it is settled. */
export interface HeistRecord extends Bookkeeping {
	guildId: string;
	channelId: string;
	messageId: string | null;
	leaderId: string;
	stake: number;
	/** Whoever is still listed holds a stake in escrow: settling takes each one off before paying or refunding them. */
	crew: HeistMember[];
	gear?: HeistGear | null;
	/** `done` holds nothing but payouts still on their way, and the next heist may take its place. */
	status: "forming" | "playing" | "done";
	startsAt: Date;
	createdAt: Date;
	updatedAt: Date;
}

const heistSchema = new Schema<HeistRecord>(
	{
		guildId: { type: String, required: true, unique: true },
		channelId: { type: String, required: true },
		messageId: { type: String, default: null },
		leaderId: { type: String, required: true },
		stake: { type: Number, required: true, min: 1 },
		crew: {
			type: [{ _id: false, userId: { type: String, required: true }, joinedAt: { type: Date, required: true } }],
			default: [],
		},
		gear: {
			type: new Schema<HeistGear>(
				{ userId: { type: String, required: true }, held: { type: Number, required: true, min: 0 } },
				{ _id: false },
			),
			default: null,
		},
		status: { type: String, enum: ["forming", "playing", "done"], default: "forming" },
		startsAt: { type: Date, required: true },
		...bookFields(),
	},
	{ timestamps: true },
);

indexBook(heistSchema);

export const Heist = model<HeistRecord>("heists", heistSchema);
