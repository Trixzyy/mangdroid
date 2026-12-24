import { model, Schema } from "mongoose";
import { DAY_MS, SECOND_MS } from "@config/constants";

/** One server's shared goal for one week: how many trips its members made together. It names nobody. */
export interface ServerGoal {
	guildId: string;
	/** The Monday the week starts on, in UTC, as `YYYY-MM-DD`. */
	week: string;
	trips: number;
	target: number;
	createdAt: Date;
	updatedAt: Date;
}

/** Long past the week after it, which is the last one that reads it. */
const KEPT_MS = 30 * DAY_MS;

const serverGoalSchema = new Schema<ServerGoal>(
	{
		guildId: { type: String, required: true },
		week: { type: String, required: true },
		trips: { type: Number, required: true, default: 0, min: 0 },
		target: { type: Number, required: true, min: 1 },
	},
	{ timestamps: true },
);

serverGoalSchema.index({ guildId: 1, week: 1 }, { unique: true });
serverGoalSchema.index({ createdAt: 1 }, { expireAfterSeconds: KEPT_MS / SECOND_MS });

export const ServerGoalEntry = model<ServerGoal>("servergoals", serverGoalSchema);
