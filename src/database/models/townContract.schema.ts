import { model, Schema } from "mongoose";
import { DAY_MS, SECOND_MS } from "@config/constants";

/** One server's town contract for one stretch of days: what it asks and how far everybody is together. It names nobody. */
export interface TownContract {
	guildId: string;
	/** The UTC day it opened on, as `YYYY-MM-DD`. */
	turn: string;
	/** Which contract it is, by its id in `CONTRACTS`. */
	kind: string;
	/** How much of each kind of action it asks for, and how much there is. */
	targets: Record<string, number>;
	totals: Record<string, number>;
	/** How many people have helped often enough to be paid. */
	helpers: number;
	/** Whether every part was filled, which is told and counted once. */
	filled: boolean;
	createdAt: Date;
	updatedAt: Date;
}

/** Long past the contract after it, which is the last time it is read. */
const KEPT_MS = 30 * DAY_MS;

const townContractSchema = new Schema<TownContract>(
	{
		guildId: { type: String, required: true },
		turn: { type: String, required: true },
		kind: { type: String, required: true },
		targets: { type: Schema.Types.Mixed, required: true },
		totals: { type: Schema.Types.Mixed, default: {} },
		helpers: { type: Number, default: 0 },
		filled: { type: Boolean, default: false },
	},
	{ timestamps: true, minimize: false },
);

townContractSchema.index({ guildId: 1, turn: 1 }, { unique: true });
townContractSchema.index({ createdAt: 1 }, { expireAfterSeconds: KEPT_MS / SECOND_MS });

export const TownContractEntry = model<TownContract>("towncontracts", townContractSchema);
