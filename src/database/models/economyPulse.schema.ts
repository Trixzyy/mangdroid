import { model, Schema } from "mongoose";
import { LIVE_ECONOMY } from "@testify/shared";

/**
 * What every wallet and bank in a server added up to at the start of an hour. Names nobody, and `_id` is the server and
 * hour, so a second count of the same hour changes nothing.
 */
export interface EconomyPulse {
	_id: string;
	guildId: string;
	at: Date;
	liquid: number;
}

const economyPulseSchema = new Schema<EconomyPulse>(
	{
		_id: { type: String, required: true },
		guildId: { type: String, required: true },
		at: { type: Date, required: true },
		liquid: { type: Number, required: true },
	},
	{ versionKey: false },
);

economyPulseSchema.index({ guildId: 1, at: 1 });
economyPulseSchema.index({ at: 1 }, { expireAfterSeconds: LIVE_ECONOMY.keepDays * 24 * 60 * 60 });

export const EconomyPulseEntry = model<EconomyPulse>("economypulses", economyPulseSchema);
