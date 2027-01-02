import { DAY_MS } from "@config/constants";
import { HELD_ONLY_SOURCES, MONEY_SOURCES } from "@config/moneySources";
import { moneyDay } from "@database/economyBook.util";
import { type MoneyDayRecord, type MoneySnapshot } from "@database/models/economyDay.schema";
import { type MoneySums } from "@database/models/moneyBook.schema";
import { openedAt } from "@database/repositories/economyOpeningRepository";
import { moneyDaysBetween, moneyRecordEnds } from "@database/repositories/economySnapshotRepository";
import {
	type MoneyCount,
	type MoneyDaySummary,
	type MoneyKind,
	type MoneyLine,
	type MoneyMeasure,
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

const sumOf = (lines: readonly MoneyLine[]): number => lines.reduce((sum, { amount }) => sum + amount, 0);

/**
 * The day a reset opened the economy again also holds the closing of everything before it, which would dwarf the new
 * economy and is no part of it. The closing line is put back to what was made earlier that day and went with the reset.
 */
function withoutClosing(summary: MoneyDaySummary): MoneyDaySummary {
	const { flows, count } = summary;
	if (flows === null) return summary;
	const reopened = (measure: MoneyMeasure, closing: string): MoneyLine[] => {
		const rest = flows[measure].filter(({ source }) => source !== closing);
		const left = count === null ? 0 : count.figures[measure] - sumOf(rest);
		if (left >= 0) return rest;
		return [...rest, { source: closing, kind: kindOf(closing), amount: left }].sort(
			(one, other) => Math.abs(other.amount) - Math.abs(one.amount),
		);
	};
	return {
		...summary,
		flows: {
			liquid: reopened("liquid", "account-closed"),
			held: reopened("held", "held-closed"),
			property: reopened("property", "account-closed"),
		},
	};
}

const latest = (...days: (string | null)[]): string | null =>
	days.reduce((newest, day) => (newest === null || (day !== null && day > newest) ? day : newest), null);

/**
 * The day that is still going is left out: its totals grow within seconds of each payment, so watching them would show
 * when each one was made. So is everything from before a reset, which is another economy.
 */
export async function readMoneyReport(
	guildId: string,
	days: MoneyWindow,
	now: number = Date.now(),
): Promise<MoneyReport> {
	const today = moneyDay(now);
	const reset = await openedAt(guildId);
	const openedOn = reset === null ? null : moneyDay(reset.getTime());
	const from = latest(moneyDay(now - days * DAY_MS), openedOn) ?? today;
	const [records, ends] = await Promise.all([
		moneyDaysBetween(guildId, from, today),
		moneyRecordEnds(guildId, today, openedOn ?? ""),
	]);
	const byDay = new Map(records.map((record) => [record.day, record]));
	const daily = Array.from({ length: days }, (_, index) => moneyDay(now - (days - index) * DAY_MS))
		.filter((day) => ends.first !== null && day >= ends.first)
		.map((day) => summaryOf(day, byDay.get(day)))
		.map((summary) => (summary.day === openedOn ? withoutClosing(summary) : summary));

	return {
		days,
		openedOn,
		countedSince: ends.firstCounted,
		latest: ends.newest === null ? null : countOf(ends.newest.day, ends.newest.snapshot),
		daily,
	};
}
