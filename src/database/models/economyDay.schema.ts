import { model, Schema } from "mongoose";
import { type Activity, type MoneySource } from "@config/moneySources";

/** How much one source moved, below zero when it left balances, and in how many changes. */
export interface MoneySum {
	amount: number;
	count: number;
}

/**
 * What both daily records share. Neither has timestamps, and `_id` is the server and day rather than an ObjectId,
 * which carries the moment it was made.
 */
interface DayRecord {
	_id: string;
	guildId: string;
	/** The UTC day, as `YYYY-MM-DD`. */
	day: string;
	/** Random numbers of batches added here that an account may still be holding; empty again within moments. */
	applied: string[];
	/** A new random value with every write, so a write worked out from an older read changes nothing. */
	mark: string;
}

/** One server's money on one day, by source. Names nobody. */
export interface MoneyDayRecord extends DayRecord {
	sources: Partial<Record<MoneySource, MoneySum>>;
}

/** How often each kind of activity was finished in one server on one day. Names nobody. */
export interface ActivityDayRecord extends DayRecord {
	activities: Partial<Record<Activity, number>>;
}

const shared = (): object => ({
	_id: { type: String, required: true },
	guildId: { type: String, required: true },
	day: { type: String, required: true },
	applied: { type: [String], default: [] },
	mark: { type: String, required: true },
});

const moneyDaySchema = new Schema<MoneyDayRecord>(
	{ ...shared(), sources: { type: Schema.Types.Mixed, default: {} } },
	{ minimize: false, versionKey: false },
);

const activityDaySchema = new Schema<ActivityDayRecord>(
	{ ...shared(), activities: { type: Schema.Types.Mixed, default: {} } },
	{ minimize: false, versionKey: false },
);

for (const schema of [moneyDaySchema, activityDaySchema]) {
	schema.index({ guildId: 1, day: -1 });
	schema.index({ applied: 1 });
}

export const MoneyDay = model<MoneyDayRecord>("economymoneydays", moneyDaySchema);
export const ActivityDay = model<ActivityDayRecord>("economyactivitydays", activityDaySchema);
