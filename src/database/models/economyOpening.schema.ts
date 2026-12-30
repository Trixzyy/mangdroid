import { model, Schema } from "mongoose";

/** When a server's economy started again after a reset, and who had an account before it; it holds nothing else. */
export interface EconomyOpening {
	guildId: string;
	openedAt: Date;
	memberIds: string[];
}

const economyOpeningSchema = new Schema<EconomyOpening>({
	guildId: { type: String, required: true, unique: true },
	openedAt: { type: Date, required: true },
	memberIds: { type: [String], default: [] },
});

export const EconomyOpeningEntry = model<EconomyOpening>("economyopenings", economyOpeningSchema);
