import {
	MONEY_MEASURES,
	type MoneyCount,
	type MoneyDaySummary,
	type MoneyLine,
	type MoneyMeasure,
} from "@testify/shared";

export function totalOf(count: MoneyCount): number {
	return MONEY_MEASURES.reduce((sum, measure) => sum + count.figures[measure], 0);
}

/** Null when there was nothing to compare with, which is never the same as nothing being wrong. */
export function booksMatch({ comparison }: MoneyCount): boolean | null {
	if (comparison === null) return null;
	return comparison.undelivered === 0 && MONEY_MEASURES.every((measure) => comparison.unreconciled[measure] === 0);
}

export const WHOLE_PERIOD = "all";

/** One day's lines, or every recorded day's added up by source, with how many days that left out; null without any. */
export function flowsOf(
	daily: readonly MoneyDaySummary[],
	chosen: string,
	measure: MoneyMeasure,
): { lines: MoneyLine[]; into: MoneyLine[]; out: MoneyLine[]; net: number; missing: number } | null {
	const days = daily.filter(({ day, flows }) => flows !== null && (chosen === WHOLE_PERIOD || day === chosen));
	if (days.length === 0) return null;

	const sums = new Map<string, MoneyLine>();
	for (const line of days.flatMap(({ flows }) => flows?.[measure] ?? [])) {
		sums.set(line.source, { ...line, amount: (sums.get(line.source)?.amount ?? 0) + line.amount });
	}
	const lines = [...sums.values()]
		.filter(({ amount }) => amount !== 0)
		.sort((one, other) => Math.abs(other.amount) - Math.abs(one.amount));

	return {
		lines,
		into: lines.filter(({ amount }) => amount > 0),
		out: lines.filter(({ amount }) => amount < 0),
		net: lines.reduce((sum, { amount }) => sum + amount, 0),
		missing: chosen === WHOLE_PERIOD ? daily.length - days.length : 0,
	};
}

export interface TrendPoint {
	day: string;
	value: number | null;
	/** Across and up, as percentages of the chart. */
	x: number;
	y: number | null;
}

const EDGE = 8;

/** Drawn between the lowest and the highest figure rather than from zero, so a small change can still be seen. */
export function placed(values: readonly (number | null)[]): Pick<TrendPoint, "value" | "x" | "y">[] {
	const counted = values.filter((value) => value !== null);
	const low = Math.min(...counted);
	const span = Math.max(...counted) - low;

	return values.map((value, index) => {
		const share = value === null ? null : span === 0 ? 0.5 : (value - low) / span;
		return {
			value,
			x: ((index + 0.5) / values.length) * 100,
			y: share === null ? null : EDGE + share * (100 - 2 * EDGE),
		};
	});
}

export function trendOf(daily: readonly MoneyDaySummary[], measure: MoneyMeasure): TrendPoint[] {
	const points = placed(daily.map(({ count }) => count?.figures[measure] ?? null));
	return daily.map(({ day }, index) => ({ day, ...points[index]! }));
}

/** An SVG path that stops at a day nobody counted, rather than drawing a figure for it. */
export function trendPath(points: readonly Pick<TrendPoint, "x" | "y">[]): string {
	let drawing = false;
	const parts: string[] = [];
	for (const { x, y } of points) {
		if (y !== null) parts.push(`${drawing ? "L" : "M"}${x.toFixed(2)} ${(100 - y).toFixed(2)}`);
		drawing = y !== null;
	}
	return parts.join(" ");
}
