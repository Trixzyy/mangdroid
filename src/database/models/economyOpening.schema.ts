import { model, Schema } from "mongoose";

/** One title somebody had before the reset and is given back with their new account. */
export interface KeptTitle {
	userId: string;
	title: string;
}

/** When a server's economy started again after a reset, and who had an account and which titles before it; nothing else. */
export interface EconomyOpening {
	guildId: string;
	openedAt: Date;
	memberIds: string[];
	/** Added later, so absent on the first reset's record. */
	keptTitles?: KeptTitle[];
}

const economyOpeningSchema = new Schema<EconomyOpening>({
	guildId: { type: String, required: true, unique: true },
	openedAt: { type: Date, required: true },
	memberIds: { type: [String], default: [] },
	keptTitles: { type: [{ _id: false, userId: String, title: String }], default: [] },
});

export const EconomyOpeningEntry = model<EconomyOpening>("economyopenings", economyOpeningSchema);
