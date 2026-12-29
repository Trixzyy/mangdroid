import { Schema, type SchemaDefinitionProperty } from "mongoose";
import {
	type Activity,
	type HeldSource,
	type MoneyIn,
	type MoneySource,
	type PropertySource,
} from "@config/moneySources";

/** How much one source moved, below zero when it went out, and in how many changes. */
export interface MoneySum {
	amount: number;
	count: number;
}

export type MoneySums<S extends string> = Partial<Record<S, MoneySum>>;

/** What one record did on one UTC day and has not been added to the server's daily records yet. */
export interface WaitingTotals {
	/** Wallets and banks. */
	money?: MoneySums<MoneySource>;
	/** What the bot holds for members: stakes, pots, the stash, and payments between two of them. */
	held?: MoneySums<HeldSource>;
	/** Houses and businesses, at the price paid. */
	property?: MoneySums<PropertySource>;
	did?: Partial<Record<Activity, number>>;
}

/** One day of waiting totals on its way to the daily records, under a random number each record takes once. */
export interface FlushingBatch {
	batch: string;
	day: string;
	totals: WaitingTotals;
}

/** A record that holds money for members, and that money can be on its way into. */
export type Keeper = "heist" | "bounty" | "lottery" | "stash";

/** Set on money on its way from an account into something that holds it, until that is known to have it. */
export interface Placing {
	into: Keeper;
	/** Which one, where a server can have several. */
	id?: string;
	/** What it is held as, on the account until it is in and on the other record from then on. */
	as: HeldSource;
	/** The purse it came out of, which it goes back to. */
	purse: "wallet" | "bank";
}

/** Money that has left where it was and is on its way to an account, kept until it is known to have arrived. */
export interface OwedNote {
	id: string;
	toId: string;
	/** What is held until it arrives; a heist's winnings are new money, so they are only in `parts`. */
	amount: number;
	/** What the money is booked as when it arrives. */
	into: MoneyIn;
	/** Money for a game rather than for somebody: `toId` and `into` then say who gets it back, and as what, if it stays out. */
	placing?: Placing;
	/** Everything the account gets, for a payout made of several sources; otherwise it is `amount` as `into`. */
	parts?: Partial<Record<MoneyIn, number>>;
	/** Set when no account may be opened for it, so that it ends if theirs is gone. */
	onlyIfOpen?: boolean;
	/** Set once it is no longer to be delivered: it goes back to its sender, or ends when there is none. */
	returning?: boolean;
	/** How often the writer has failed to deliver it, and when it may try again. */
	tries?: number;
	retryAt?: number;
}

/** What every record that holds money carries: absent whenever nothing is on its way to the daily records. */
export interface Bookkeeping {
	waiting?: Record<string, WaitingTotals>;
	flushing?: FlushingBatch;
	/** Set while there is anything to write, which is how the writer finds the record. */
	unwritten?: boolean;
	owed?: OwedNote[];
	/** Ids of owed notes taken in here whose sender still holds them, so none is taken in twice. */
	settled?: string[];
	/** A new random value whenever an id leaves `settled`, so a change worked out from an older read is refused. */
	mark?: string;
}

const placingSchema = new Schema<Placing>(
	{
		into: { type: String, required: true },
		id: { type: String },
		as: { type: String, required: true },
		purse: { type: String, required: true },
	},
	{ _id: false, id: false },
);

const owedNoteSchema = new Schema<OwedNote>(
	{
		id: { type: String, required: true },
		toId: { type: String, required: true },
		amount: { type: Number, required: true },
		into: { type: String, required: true },
		placing: { type: placingSchema },
		parts: { type: Schema.Types.Mixed },
		onlyIfOpen: { type: Boolean },
		returning: { type: Boolean },
		tries: { type: Number },
		retryAt: { type: Number },
	},
	{ _id: false, id: false },
);

export const bookFields = (): Record<keyof Bookkeeping, SchemaDefinitionProperty> => ({
	waiting: { type: Schema.Types.Mixed },
	flushing: { type: Schema.Types.Mixed },
	unwritten: { type: Boolean },
	owed: { type: [owedNoteSchema], default: undefined },
	settled: { type: [String], default: undefined },
	mark: { type: String },
});

/** Sparse, since almost every record has none of these almost all of the time. */
export function indexBook(schema: { index: (fields: Record<string, 1>, options: { sparse: true }) => unknown }): void {
	schema.index({ unwritten: 1 }, { sparse: true });
	schema.index({ "flushing.batch": 1 }, { sparse: true });
	schema.index({ "owed.id": 1 }, { sparse: true });
	schema.index({ "owed.toId": 1 }, { sparse: true });
}
