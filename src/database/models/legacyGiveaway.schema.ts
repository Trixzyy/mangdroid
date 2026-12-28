import { model, Schema } from "mongoose";

/** What `discord-giveaways` kept, read once to carry each giveaway over and otherwise left as it was. */
export interface LegacyGiveawayRecord {
	messageId: string;
	channelId: string;
	guildId: string;
	startAt: number;
	endAt: number;
	ended: boolean;
	winnerCount: number;
	prize: string;
	/** A mention, `<@id>`. */
	hostedBy?: string;
	winnerIds?: string[];
	carriedOverAt?: Date | null;
}

const legacyGiveawaySchema = new Schema<LegacyGiveawayRecord>(
	{
		messageId: { type: String, required: true },
		channelId: { type: String, required: true },
		guildId: { type: String, required: true },
		startAt: { type: Number, required: true },
		endAt: { type: Number, required: true },
		ended: { type: Boolean, required: true, default: false },
		winnerCount: { type: Number, required: true, default: 1 },
		prize: { type: String, required: true },
		hostedBy: String,
		winnerIds: { type: [String], default: undefined },
		carriedOverAt: { type: Date, default: null },
	},
	{ id: false },
);

legacyGiveawaySchema.index({ messageId: 1 }, { unique: true });
legacyGiveawaySchema.index({ guildId: 1, ended: 1 });

export const LegacyGiveaway = model<LegacyGiveawayRecord>("giveaways_x", legacyGiveawaySchema);
