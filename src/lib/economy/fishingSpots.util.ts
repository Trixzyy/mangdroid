import { FISHING_SPOTS, HOUR_MS } from "@config/constants";
import { type EconomyAccount } from "@database/models/economy.schema";
import { type LootTable, LOOT_TABLES, type TableRow } from "@lib/economy/gathering.util";

/** Where a line can be cast. Every spot is worth the same on average; what differs is which fish are there, and when. */

/** The parts of a day, by the hour in UTC each one starts: one clock for everybody, as the quests have. */
const PARTS = [
	{ id: "morning", from: 5 },
	{ id: "day", from: 11 },
	{ id: "evening", from: 17 },
	{ id: "night", from: 22 },
] as const;

export type DayPart = (typeof PARTS)[number]["id"];

/** The part of the day it is, and when the next one starts. */
export function dayPart(now: number): { part: DayPart; until: number } {
	const midnight = new Date(now).setUTCHours(0, 0, 0, 0);
	const hour = new Date(now).getUTCHours();
	const next = PARTS.findIndex((part) => hour < part.from);
	// Before the first part of today it is still last night; after the last one, night runs into tomorrow.
	const until = next === -1 ? PARTS[0].from + 24 : PARTS[next]!.from;
	return { part: PARTS.at(next === -1 ? -1 : next - 1)!.id, until: midnight + until * HOUR_MS };
}

type RodTable = Exclude<LootTable, "rifle">;

export interface FishingSpot {
	id: "pier" | "pond" | "river" | "sea";
	name: string;
	emoji: string;
	/** How a catch there is told: "You caught a Perch at the pond". */
	where: string;
	/** What sets it apart, in a few words. */
	about: string;
	/** What gets somebody out there for a day. */
	ticket?: number;
	rows: Record<RodTable, readonly TableRow[]>;
	/** Fish that take the last row's turn at one part of the day, for the same price and odds. */
	visitors?: { usual: string; at: Partial<Record<DayPart, string>> };
}

const row = (id: string, weight: number): TableRow => ({ id, weight });
const rodJunk = [row("old_boot", 15), row("tin_can", 10)];
const carbonJunk = [row("old_boot", 5), row("tin_can", 5)];

/** The pier comes first: it is where everybody fished before there was a choice, and where they still do until they pick. */
export const SPOTS: readonly FishingSpot[] = [
	{
		id: "pier",
		name: "The pier",
		emoji: "⚓",
		where: "off the pier",
		about: "A bit of everything",
		rows: { rod: LOOT_TABLES.rod, carbon: LOOT_TABLES.carbon },
	},
	{
		id: "pond",
		name: "The pond",
		emoji: "🪷",
		where: "at the pond",
		about: "Small and steady",
		rows: {
			rod: [...rodJunk, row("perch", 35), row("roach", 22), row("tench", 12), row("mirror_carp", 6)],
			carbon: [...carbonJunk, row("perch", 20), row("roach", 21), row("tench", 32), row("mirror_carp", 17)],
		},
		visitors: { usual: "tench", at: { morning: "rudd", night: "eel" } },
	},
	{
		id: "river",
		name: "The river",
		emoji: "🏞️",
		where: "in the river",
		about: "Now and then something big",
		rows: {
			rod: [...rodJunk, row("grayling", 37), row("trout", 20), row("chub", 11), row("pike", 6), row("sturgeon", 1)],
			carbon: [
				...carbonJunk,
				row("grayling", 25),
				row("trout", 27),
				row("chub", 22),
				row("pike", 12),
				row("sturgeon", 4),
			],
		},
		visitors: { usual: "chub", at: { morning: "dace", evening: "barbel" } },
	},
	{
		id: "sea",
		name: "The deep sea",
		emoji: "🚤",
		where: "out at sea",
		about: "Mostly small fry, once in a while a giant",
		ticket: FISHING_SPOTS.boatTicket,
		rows: {
			rod: [...rodJunk, row("herring", 40), row("squid", 23), row("sea_bass", 7), row("marlin", 4), row("oarfish", 1)],
			carbon: [
				...carbonJunk,
				row("herring", 33),
				row("squid", 33),
				row("sea_bass", 15),
				row("marlin", 7),
				row("oarfish", 2),
			],
		},
		visitors: { usual: "sea_bass", at: { evening: "red_snapper", night: "anglerfish" } },
	},
];

export function findSpot(id: string | null | undefined): FishingSpot {
	return SPOTS.find((spot) => spot.id === id) ?? SPOTS[0]!;
}

export function isSpotId(id: string): id is FishingSpot["id"] {
	return SPOTS.some((spot) => spot.id === id);
}

/** The rows a cast there rolls on right now. */
export function spotRows(spot: FishingSpot, table: LootTable, now: number): readonly TableRow[] {
	const rows = spot.rows[table === "carbon" ? "carbon" : "rod"];
	const visitor = spot.visitors?.at[dayPart(now).part];
	return visitor === undefined
		? rows
		: rows.map((entry) => (entry.id === spot.visitors?.usual ? { ...entry, id: visitor } : entry));
}

/** Every fish a spot has at any hour. */
export function fishOf(spot: FishingSpot): string[] {
	const junk = rodJunk.map((entry) => entry.id);
	return [
		...spot.rows.rod.map((entry) => entry.id).filter((id) => !junk.includes(id)),
		...Object.values(spot.visitors?.at ?? {}),
	];
}

type Angler = Pick<EconomyAccount, "fishSpot" | "boatUntil">;

/** Whether a day's ticket is still good. */
export function aboard(account: Angler, now: number): boolean {
	return (account.boatUntil?.getTime() ?? 0) > now;
}

/** Where the next cast goes: the spot picked last, or the pier once a boat ticket has run out. */
export function spotOf(account: Angler, now: number): FishingSpot {
	const spot = findSpot(account.fishSpot);
	return spot.ticket !== undefined && !aboard(account, now) ? SPOTS[0]! : spot;
}
