import { setTimeout as pause } from "node:timers/promises";
import { type Model } from "mongoose";
import { PAIRED_SOURCES } from "@config/moneySources";
import { DURABLE } from "@database/economyBook.util";
import { Bounty } from "@database/models/bounty.schema";
import { Economy } from "@database/models/economy.schema";
import { MoneyDay, type MoneyDayRecord, type MoneySnapshot, type Wealth } from "@database/models/economyDay.schema";
import { Heist } from "@database/models/heist.schema";
import { Lottery } from "@database/models/lottery.schema";
import { MangoStashEntry } from "@database/models/mangoStash.schema";
import { type Bookkeeping, type MoneySums, type WaitingTotals } from "@database/models/moneyBook.schema";
import { HELD, LIQUID, PROPERTY } from "@database/moneyHeld.util";
import { openDay } from "@database/repositories/economyDayRepository";
import { lockedGuilds } from "@database/repositories/economyLockRepository";

/**
 * Counts what a server really holds and sets it against everything ever booked. Why the two can be compared while the
 * bot is running is in `docs/conventions/decisions/money-record.md`.
 */

const COUNTED = [
	{ records: Economy, holds: { liquid: LIQUID, held: HELD.account, property: PROPERTY } },
	{ records: Heist, holds: { held: HELD.heist } },
	{ records: Bounty, holds: { held: HELD.bounty } },
	{ records: Lottery, holds: { held: HELD.lottery } },
	{ records: MangoStashEntry, holds: { held: HELD.stash } },
] as unknown as { records: Model<Bookkeeping & { guildId: string }>; holds: Record<string, object> }[];

const PAIRED = new Set<string>(PAIRED_SOURCES);

type Tally = Wealth & { paired: number };

const nothing = (): Tally => ({ liquid: 0, held: 0, property: 0, paired: 0 });

function addSums(tally: Tally, measure: keyof Wealth, sums: MoneySums<string> = {}): void {
	for (const [source, sum] of Object.entries(sums)) {
		const amount = sum?.amount ?? 0;
		tally[measure] += amount;
		if (measure !== "property" && PAIRED.has(source)) tally.paired += amount;
	}
}

export interface Reading {
	/** What is there now, less what was booked on days after the one asked about. */
	closing: Wealth;
	/** What is there now, less everything ever booked: only an unbooked change moves it. */
	base: Wealth & { undelivered: number };
}

/** The writer never runs beside this, so only an account being closed or a second bot can get in the way. */
const READ_TRIES = 100;
const READ_PAUSE_MS = 100;

async function daysOf(guildId: string): Promise<MoneyDayRecord[]> {
	return MoneyDay.find({ guildId })
		.select("day sources held property applied mark")
		.read("primary")
		.readConcern("majority")
		.lean<MoneyDayRecord[]>()
		.exec();
}

const marksOf = (days: readonly MoneyDayRecord[]): string =>
	days
		.map(({ _id, mark }) => `${_id}=${mark}`)
		.sort()
		.join();

/**
 * Reads the days, then every record, then the days once more. A batch is either still on its record or on its day, and a
 * day changes its `mark` whenever that changes, so a reading between two equal marks has each batch exactly once.
 */
export async function readWealth(guildId: string, day: string): Promise<Reading> {
	for (let attempt = 0; attempt < READ_TRIES; attempt += 1) {
		const days = await daysOf(guildId);
		const applied = new Set(days.flatMap((record) => record.applied));
		const there = nothing();
		const all = nothing();
		const later = nothing();
		const book = (on: string, { money, held, property }: WaitingTotals): void => {
			for (const tally of on > day ? [all, later] : [all]) {
				addSums(tally, "liquid", money);
				addSums(tally, "held", held);
				addSums(tally, "property", property);
			}
		};

		for (const { day: on, sources, held, property } of days) {
			book(on, { money: sources, ...(held ? { held } : {}), ...(property ? { property } : {}) });
		}
		for (const { records, holds } of COUNTED) {
			const rows = records
				.aggregate<Bookkeeping & Partial<Wealth>>([
					{ $match: { guildId } },
					{ $project: { ...holds, waiting: 1, flushing: 1 } },
				])
				.read("primary")
				.readConcern("majority")
				.cursor<Bookkeeping & Partial<Wealth>>();
			for await (const row of rows) {
				for (const measure of ["liquid", "held", "property"] as const) there[measure] += row[measure] ?? 0;
				for (const [on, totals] of Object.entries(row.waiting ?? {})) book(on, totals);
				if (row.flushing !== undefined && !applied.has(row.flushing.batch)) {
					book(row.flushing.day, row.flushing.totals);
				}
			}
		}
		if (marksOf(await daysOf(guildId)) !== marksOf(days)) {
			await pause(READ_PAUSE_MS);
			continue;
		}

		const less = (from: Wealth, taken: Wealth): Wealth => ({
			liquid: from.liquid - taken.liquid,
			held: from.held - taken.held,
			property: from.property - taken.property,
		});
		return { closing: less(there, later), base: { ...less(there, all), undelivered: 0 - all.paired } };
	}
	throw new Error("A server was too busy to be counted. It is tried again.");
}

/** What the bot is keeping for a server's members at this moment: every stake, pot and payment on its way. */
export async function heldNow(guildId: string): Promise<number> {
	const sums = await Promise.all(
		COUNTED.map(async ({ records, holds }) =>
			records
				.aggregate<{ held: number }>([{ $match: { guildId } }, { $group: { _id: null, held: { $sum: holds.held } } }])
				.exec(),
		),
	);
	return sums.flat().reduce((total, { held }) => total + held, 0);
}

/** Servers with money in them, or a record of any, whose day has not been closed; a locked one waits. */
export async function serversToCount(day: string): Promise<string[]> {
	const locked = await lockedGuilds();
	const found = new Set<string>(await MoneyDay.distinct("guildId", {}).exec());
	for (const { records } of COUNTED)
		for (const id of await records.distinct("guildId", {}).exec()) found.add(String(id));
	const done = new Set(await MoneyDay.distinct("guildId", { day, snapshot: { $exists: true } }).exec());
	return [...found].filter((guildId) => !done.has(guildId) && !locked.includes(guildId));
}

/** The reading set against the snapshot before it. The first has none, and is what every later one starts from. */
export async function compareReading(guildId: string, day: string, { closing, base }: Reading): Promise<MoneySnapshot> {
	const before = await MoneyDay.findOne({ guildId, day: { $lt: day }, snapshot: { $exists: true } })
		.sort({ day: -1 })
		.select("day snapshot")
		.lean<Pick<MoneyDayRecord, "day" | "snapshot">>()
		.exec();
	const last = before?.snapshot?.base;
	if (before === null || last === undefined) {
		return { ...closing, since: null, unreconciled: null, undelivered: null, base };
	}
	return {
		...closing,
		since: before.day,
		unreconciled: {
			liquid: base.liquid - last.liquid,
			held: base.held - last.held,
			property: base.property - last.property,
		},
		undelivered: base.undelivered - last.undelivered,
		base,
	};
}

/** Kept once: a second worker finds the day closed and changes nothing. */
export async function closeMoneyDay(guildId: string, day: string, snapshot: MoneySnapshot): Promise<boolean> {
	const { _id } = await openDay(MoneyDay, guildId, day);
	const saved = await MoneyDay.updateOne({ _id, snapshot: { $exists: false } }, { $set: { snapshot } }, DURABLE).exec();
	return saved.modifiedCount === 1;
}

/** A server's daily records from `from` up to, and never including, `before`. */
export async function moneyDaysBetween(guildId: string, from: string, before: string): Promise<MoneyDayRecord[]> {
	return MoneyDay.find({ guildId, day: { $gte: from, $lt: before } })
		.select("day sources held property snapshot")
		.sort({ day: 1 })
		.lean<MoneyDayRecord[]>()
		.exec();
}

type CountedDay = Pick<MoneyDayRecord, "day" | "snapshot">;

/** From `from` on, the first day with a record of any kind, and the first and the newest that were counted. */
export async function moneyRecordEnds(
	guildId: string,
	before: string,
	from = "",
): Promise<{ first: string | null; firstCounted: string | null; newest: CountedDay | null }> {
	const end = async (counted: boolean, direction: 1 | -1): Promise<CountedDay | null> =>
		MoneyDay.findOne({ guildId, day: { $gte: from, $lt: before }, ...(counted ? { snapshot: { $exists: true } } : {}) })
			.select("day snapshot")
			.sort({ day: direction })
			.lean<CountedDay>()
			.exec();
	const [first, firstCounted, newest] = await Promise.all([end(false, 1), end(true, 1), end(true, -1)]);
	return { first: first?.day ?? null, firstCounted: firstCounted?.day ?? null, newest };
}
