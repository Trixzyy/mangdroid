import { DAY_MS } from "@config/constants";
import { HELD_ONLY_SOURCES, MONEY_SOURCES } from "@config/moneySources";
import { moneyDay } from "@database/economyBook.util";
import { type MoneyDayRecord, type MoneySnapshot } from "@database/models/economyDay.schema";
import { type MoneySums } from "@database/models/moneyBook.schema";
import { moneyDaysBetween, moneyRecordEnds } from "@database/repositories/economySnapshotRepository";
import {
	type MoneyCount,
	type MoneyDaySummary,
	type MoneyKind,
	type MoneyLine,
	type MoneyReport,
	type MoneyWindow,
} from "@testify/shared";

function kindOf(source: string): MoneyKind | null {
	if (Object.hasOwn(MONEY_SOURCES, source)) return MONEY_SOURCES[source as keyof typeof MONEY_SOURCES].kind;
	if (Object.hasOwn(HELD_ONLY_SOURCES, source)) return HELD_ONLY_SOURCES[source as keyof typeof HELD_ONLY_SOURCES];
	return null;
}

/** The count of each source is left out: once a day, an amount booked once is what one member was paid. */
function linesOf(sums: MoneySums<string> = {}): MoneyLine[] {
	return Object.entries(sums)
		.map(([source, sum]) => ({ source, kind: kindOf(source), amount: sum?.amount ?? 0 }))
		.filter(({ amount }) => amount !== 0)
		.sort((one, other) => Math.abs(other.amount) - Math.abs(one.amount) || one.source.localeCompare(other.source));
}

function countOf(day: string, snapshot: MoneySnapshot | undefined): MoneyCount | null {
	if (snapshot === undefined) return null;
	const { liquid, held, property, since, unreconciled, undelivered } = snapshot;
	return {
		day,
		figures: { liquid, held, property },
		comparison:
			since === null || unreconciled === null || undelivered === null ? null : { since, unreconciled, undelivered },
	};
}

function summaryOf(day: string, record: MoneyDayRecord | undefined): MoneyDaySummary {
	return {
		day,
		count: countOf(day, record?.snapshot),
		flows:
			record === undefined
				? null
				: { liquid: linesOf(record.sources), held: linesOf(record.held), property: linesOf(record.property) },
	};
}

/**
 * The day that is still going is left out: its totals grow within seconds of each payment, so watching them would show
 * when each one was made.
 */
export async function readMoneyReport(
	guildId: string,
	days: MoneyWindow,
	now: number = Date.now(),
): Promise<MoneyReport> {
	const today = moneyDay(now);
	const opens = moneyDay(now - days * DAY_MS);
	const [records, ends] = await Promise.all([moneyDaysBetween(guildId, opens, today), moneyRecordEnds(guildId, today)]);
	const byDay = new Map(records.map((record) => [record.day, record]));
	const daily = Array.from({ length: days }, (_, index) => moneyDay(now - (days - index) * DAY_MS))
		.filter((day) => ends.first !== null && day >= ends.first)
		.map((day) => summaryOf(day, byDay.get(day)));

	return {
		days,
		countedSince: ends.firstCounted,
		latest: ends.newest === null ? null : countOf(ends.newest.day, ends.newest.snapshot),
		daily,
	};
}
