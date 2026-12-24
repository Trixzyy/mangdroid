import {
	APPLICATION_LIMITS,
	MINUTES_IN_DAY,
	MINUTES_IN_WEEK,
	minutesIn,
	shiftAvailability,
	sharedMinutes,
	WEEKDAYS,
	type Weekday,
	weekFromSpans,
	type WeeklyAvailability,
	type WeekSpan,
	weekSpans,
} from "@testify/shared";
import { type TFunction } from "i18next";
import { type TranslationKey } from "@/i18n";
import { formatUnit } from "@/lib/intl";

/** The week as a person thinks of it: seven days by four named parts, over the exact times that are stored. */

export const BLOCKS = ["morning", "afternoon", "evening", "late"] as const;

export type Block = (typeof BLOCKS)[number];

const HOUR = 60;

/** Late night belongs to the day it began on, so Friday's runs into Saturday. */
const BLOCK_HOURS: Readonly<Record<Block, readonly [number, number]>> = {
	morning: [8, 12],
	afternoon: [12, 17],
	evening: [17, 22],
	late: [22, 26],
};

export const BLOCK_LABEL: Readonly<Record<Block, TranslationKey>> = {
	morning: "applications.blockMorning",
	afternoon: "applications.blockAfternoon",
	evening: "applications.blockEvening",
	late: "applications.blockLate",
};

const MOSTLY: Readonly<Record<Block, TranslationKey>> = {
	morning: "applications.hoursMostlyMorning",
	afternoon: "applications.hoursMostlyAfternoon",
	evening: "applications.hoursMostlyEvening",
	late: "applications.hoursMostlyLate",
};

const two = (value: number): string => String(value % 24).padStart(2, "0");

export function blockTimes(block: Block): { start: string; end: string } {
	const [from, to] = BLOCK_HOURS[block];
	return { start: `${two(from)}:00`, end: `${two(to)}:00` };
}

function blockSpans(day: Weekday, block: Block): WeekSpan[] {
	const midnight = WEEKDAYS.indexOf(day) * MINUTES_IN_DAY;
	const [from, to] = BLOCK_HOURS[block];
	const start = midnight + from * HOUR;
	const end = midnight + to * HOUR;
	return end <= MINUTES_IN_WEEK
		? [{ start, end }]
		: [
				{ start, end: MINUTES_IN_WEEK },
				{ start: 0, end: end - MINUTES_IN_WEEK },
			];
}

function without(spans: readonly WeekSpan[], taken: readonly WeekSpan[]): WeekSpan[] {
	return taken.reduce<WeekSpan[]>(
		(left, { start, end }) =>
			left.flatMap((span) =>
				[
					{ start: span.start, end: Math.min(span.end, start) },
					{ start: Math.max(span.start, end), end: span.end },
				].filter((part) => part.end > part.start),
			),
		[...spans],
	);
}

export type BlockState = "on" | "part" | "off";

export function blockState(week: WeeklyAvailability, day: Weekday, block: Block): BlockState {
	const wanted = blockSpans(day, block);
	const held = sharedMinutes(weekSpans(week), wanted);
	return held === 0 ? "off" : held === minutesIn(wanted) ? "on" : "part";
}

const fits = (week: WeeklyAvailability): boolean =>
	WEEKDAYS.every((day) => week[day].length <= APPLICATION_LIMITS.periodsPerDay);

/** The week as it was when the change would need more times in a day than can be stored. */
function changed(week: WeeklyAvailability, spans: readonly WeekSpan[]): WeeklyAvailability {
	const next = weekFromSpans(spans);
	return fits(next) ? next : week;
}

export function withBlocks(
	week: WeeklyAvailability,
	days: readonly Weekday[],
	blocks: readonly Block[],
): WeeklyAvailability {
	return changed(week, [
		...weekSpans(week),
		...days.flatMap((day) => blocks.flatMap((block) => blockSpans(day, block))),
	]);
}

/** A part held only in part is filled first, so a tap never takes away time somebody typed. */
export function toggledBlock(week: WeeklyAvailability, day: Weekday, block: Block): WeeklyAvailability {
	return blockState(week, day, block) === "on"
		? changed(week, without(weekSpans(week), blockSpans(day, block)))
		: withBlocks(week, [day], [block]);
}

/** Whether tapping alone could have written this week, so the grid says all there is to say. */
export function onlyBlocks(week: WeeklyAvailability): boolean {
	const blocks = WEEKDAYS.flatMap((day) =>
		BLOCKS.filter((block) => blockState(week, day, block) === "on").flatMap((block) => blockSpans(day, block)),
	);
	return without(weekSpans(week), blocks).length === 0;
}

export function copiedToEveryDay(week: WeeklyAvailability, day: Weekday): WeeklyAvailability {
	const copied = Object.fromEntries(
		WEEKDAYS.map((each) => [each, week[day].map((period) => ({ ...period }))]),
	) as WeeklyAvailability;
	return changed(week, weekSpans(copied));
}

/** The part of the day most of the time falls in, with the hours between two parts counted to neither. */
function mostly(spans: readonly WeekSpan[]): Block | null {
	const total = minutesIn(spans);
	return (
		BLOCKS.find(
			(block) =>
				sharedMinutes(
					spans,
					WEEKDAYS.flatMap((day) => blockSpans(day, block)),
				) *
					2 >
				total,
		) ?? null
	);
}

/** `About 14 hours a week, mostly evenings`, or null for an empty week. */
export function hoursText(week: WeeklyAvailability, t: TFunction): string | null {
	const spans = weekSpans(week);
	const minutes = minutesIn(spans);
	if (minutes === 0) return null;
	const part = mostly(spans);
	const hours = formatUnit(Math.max(1, Math.round(minutes / HOUR)), "hour", { display: "long" });
	return part === null ? t("applications.hoursAbout", { hours }) : t(MOSTLY[part], { hours });
}

/** A week written in one zone, as spans of the week in another. */
export function spansInZone(week: WeeklyAvailability, from: string, to: string): WeekSpan[] {
	return shiftAvailability(week, from, to).map(({ day, start, end }) => {
		const midnight = WEEKDAYS.indexOf(day) * MINUTES_IN_DAY;
		const at = (time: string): number => {
			const [hours = 0, minutes = 0] = time.split(":").map(Number);
			return midnight + hours * HOUR + minutes;
		};
		return { start: at(start), end: at(end) };
	});
}

export interface HourCell {
	/** How much of the hour the applicant is around for, from none of it to all. */
	free: "none" | "some" | "all";
	wanted: boolean;
}

/** The week hour by hour, Monday midnight first. */
export function hourCells(free: readonly WeekSpan[], wanted: readonly WeekSpan[]): HourCell[] {
	return Array.from({ length: MINUTES_IN_WEEK / HOUR }, (_, index) => {
		const hour = [{ start: index * HOUR, end: (index + 1) * HOUR }];
		const held = sharedMinutes(free, hour);
		return {
			free: held === 0 ? "none" : held >= HOUR ? "all" : "some",
			wanted: sharedMinutes(wanted, hour) > 0,
		};
	});
}

/** How much of the wanted hours a week covers; null when no hours are wanted. */
export function coverage(
	free: readonly WeekSpan[],
	wanted: readonly WeekSpan[],
): { covered: number; wanted: number } | null {
	const total = minutesIn(wanted);
	return total === 0 ? null : { covered: sharedMinutes(free, wanted) / HOUR, wanted: total / HOUR };
}

/* ─── Time zones ────────────────────────────────────────────────────────────────────────────────────────────────── */

/** `Buenos Aires` for `America/Argentina/Buenos_Aires`. */
export function zoneCity(zone: string): string {
	return (zone.split("/").at(-1) ?? zone).replaceAll("_", " ");
}

export function zoneRegion(zone: string): string {
	return zone.includes("/") ? (zone.split("/")[0] ?? zone) : zone;
}

/** Every zone the browser knows, by region, with the one in use always among them. */
export function zonesByRegion(current: string): { region: string; zones: string[] }[] {
	let known: string[] = [];
	try {
		known = Intl.supportedValuesOf("timeZone");
	} catch {
		// A browser too old to list them still offers the one it is in.
	}
	const regions = new Map<string, string[]>();
	for (const zone of [...new Set([...known, "UTC", current])].sort()) {
		const region = zoneRegion(zone);
		regions.set(region, [...(regions.get(region) ?? []), zone]);
	}
	return [...regions].map(([region, zones]) => ({ region, zones }));
}
