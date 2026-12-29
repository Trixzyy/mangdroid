import { Schema, type SchemaDefinitionProperty } from "mongoose";
import { type Activity, type HeldSource, type MoneySource, type PropertySource } from "@config/moneySources";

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

/** What every record that holds money carries: absent whenever nothing is on its way to the daily records. */
export interface Bookkeeping {
	waiting?: Record<string, WaitingTotals>;
	flushing?: FlushingBatch;
	/** Set while there is anything to write, which is how the writer finds the record. */
	unwritten?: boolean;
}

export const bookFields = (): Record<keyof Bookkeeping, SchemaDefinitionProperty> => ({
	waiting: { type: Schema.Types.Mixed },
	flushing: { type: Schema.Types.Mixed },
	unwritten: { type: Boolean },
});

/** Sparse, since almost every record has none of these almost all of the time. */
export function indexBook(schema: { index: (fields: Record<string, 1>, options: { sparse: true }) => unknown }): void {
	schema.index({ unwritten: 1 }, { sparse: true });
	schema.index({ "flushing.batch": 1 }, { sparse: true });
}
