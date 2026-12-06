import { model, Schema } from "mongoose";

/** One crew member, whose stake already left their wallet when they joined. */
export interface HeistMember {
	userId: string;
	joinedAt: Date;
}

/** The heist a server is forming or playing; at most one per server, and gone once it is settled. */
export interface HeistRecord {
	guildId: string;
	channelId: string;
	messageId: string | null;
	leaderId: string;
	stake: number;
	/** Whoever is still listed holds a stake in escrow: settling takes each one off before paying or refunding them. */
	crew: HeistMember[];
	status: "forming" | "playing";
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
		status: { type: String, enum: ["forming", "playing"], default: "forming" },
		startsAt: { type: Date, required: true },
	},
	{ timestamps: true },
);

export const Heist = model<HeistRecord>("heists", heistSchema);
