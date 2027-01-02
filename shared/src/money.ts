import { z } from "zod";

export const MONEY_WINDOWS = [7, 30, 90] as const;

export type MoneyWindow = (typeof MONEY_WINDOWS)[number];

export const moneyQuery = z.object({
	days: z.coerce
		.number()
		.int()
		.refine((days): days is MoneyWindow => MONEY_WINDOWS.some((window) => window === days), "must be 7, 30 or 90")
		.default(30),
});

/** What a source does to money, as the bot's own list of sources sorts them. */
export type MoneyKind = "created" | "destroyed" | "moved" | "held" | "property" | "reversed" | "staff" | "ended";

/** Wallets and banks, what the bot keeps for members, and houses and businesses. */
export const MONEY_MEASURES = ["liquid", "held", "property"] as const;

export type MoneyMeasure = (typeof MONEY_MEASURES)[number];

export type MoneyFigures = Record<MoneyMeasure, number>;

/** One source's money added up over a day, below zero when it left. How often it happened is never sent. */
export interface MoneyLine {
	source: string;
	/** Null for a source this version of the bot does not know. */
	kind: MoneyKind | null;
	amount: number;
}

/** What was there when the day ended, and how it compares with what was booked. */
export interface MoneyCount {
	/** A UTC day, as `YYYY-MM-DD`. */
	day: string;
	figures: MoneyFigures;
	/** Null for a server's first count, which has nothing before it to be compared with. */
	comparison: { since: string; unreconciled: MoneyFigures; undelivered: number } | null;
}

export interface MoneyDaySummary {
	/** A UTC day, as `YYYY-MM-DD`. */
	day: string;
	/** Null when the day was not counted, such as one the bot was away for. */
	count: MoneyCount | null;
	/** Null when nothing at all was recorded for the day. */
	flows: Record<MoneyMeasure, MoneyLine[]> | null;
}

export interface MoneyReport {
	days: MoneyWindow;
	/** The UTC day a reset started this economy again, before which nothing is shown; null when it never was. */
	openedOn: string | null;
	/** The first day counted, where the books start; null before that. */
	countedSince: string | null;
	/** The newest count there is, which may be older than the window. */
	latest: MoneyCount | null;
	/** Every finished day of the window since records began, oldest first. */
	daily: MoneyDaySummary[];
}
