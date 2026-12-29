import { model, Schema } from "mongoose";
import { type Activity, type HeldSource, type MoneySource, type PropertySource } from "@config/moneySources";
import { type MoneySums } from "@database/models/moneyBook.schema";

/** The three things a member's wealth is made of, added up for a whole server. */
export interface Wealth {
	/** Every wallet and bank. */
	liquid: number;
	/** What the bot holds: stakes, pots, the lottery's pool, the stash, and payments on their way. */
	held: number;
	/** Houses and businesses, at the price paid. */
	property: number;
}

/** What a server held at the end of a day, counted from the records themselves, against what was booked. */
export interface MoneySnapshot extends Wealth {
	/** The day of the snapshot before, or null for the first, which has nothing to be compared with. */
	since: string | null;
	/** What changed since then without being booked, such as a balance edited in the database. */
	unreconciled: Wealth | null;
	/** What left a balance or something held since then and never arrived where it was going; below zero if too much did. */
	undelivered: number | null;
	/** Counted less everything ever booked, which only an unbooked change moves. The next snapshot starts from it. */
	base: Wealth & { undelivered: number };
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
	/** Wallets and banks. The other two are absent on a day written before they were kept. */
	sources: MoneySums<MoneySource>;
	held?: MoneySums<HeldSource>;
	property?: MoneySums<PropertySource>;
	/** Absent until the day is over, and on a day the bot was away for. */
	snapshot?: MoneySnapshot;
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
	{
		...shared(),
		sources: { type: Schema.Types.Mixed, default: {} },
		held: { type: Schema.Types.Mixed },
		property: { type: Schema.Types.Mixed },
		snapshot: { type: Schema.Types.Mixed },
	},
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
