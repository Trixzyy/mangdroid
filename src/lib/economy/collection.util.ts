import { type EconomyAccount } from "@database/models/economy.schema";
import { type Catch, CATCHES, findCatch } from "@lib/economy/gathering.util";

/** The collection log: every catch found, the biggest of each, and the lasting luck a finished set gives. */

type CatchLog = EconomyAccount["catchLog"];

interface CatchSet {
	id: string;
	name: string;
	ids: readonly string[];
	/** Luck kept for good once every catch in the set has been found. */
	luck: number;
}

const idsOf = (unit: Catch["unit"]): string[] =>
	CATCHES.filter((entry) => entry.unit === unit && entry.rarity !== "junk").map((entry) => entry.id);

/** The three sets add up to 10 luck, the most a collection can give. */
export const CATCH_SETS: readonly CatchSet[] = [
	{ id: "fish", name: "Fishing collection", ids: idsOf("cm"), luck: 4 },
	{ id: "game", name: "Hunting collection", ids: idsOf("kg"), luck: 4 },
	{
		id: "junk",
		name: "Junk collection",
		ids: CATCHES.filter((entry) => entry.rarity === "junk").map((entry) => entry.id),
		luck: 2,
	},
];

export function foundIn(log: CatchLog, id: string): { count: number; best: number } | undefined {
	const entry = log?.[id];
	return entry !== undefined && entry.count > 0 ? { count: entry.count, best: entry.best } : undefined;
}

export function setDone(set: CatchSet, log: CatchLog): boolean {
	return set.ids.every((id) => foundIn(log, id) !== undefined);
}

/** The lasting luck of every finished set. It is worked out from the log, so there is nothing to pay twice. */
export function collectionLuck(log: CatchLog): number {
	return CATCH_SETS.filter((set) => setDone(set, log)).reduce((sum, set) => sum + set.luck, 0);
}

/** How big a catch is, from a roll in [0, 1); squared, so a real giant stays a story worth telling. */
export function sizeOf(caught: Catch, roll: number): number {
	const [smallest, biggest] = caught.size;
	return Math.round(smallest + (biggest - smallest) * Math.min(1, Math.max(0, roll)) ** 2);
}

export function sizeText(id: string, size: number): string {
	return `${String(size)} ${findCatch(id)?.unit ?? "cm"}`;
}

export interface LogNews {
	size: number;
	/** The first of its kind they ever found. */
	first: boolean;
	/** Bigger than any they had before. */
	best: boolean;
	/** The set this catch finished. */
	finished?: CatchSet;
}

/** What a catch changed in the log, from the log as it was before it. */
export function logNews(before: CatchLog, id: string, size: number): LogNews {
	const known = foundIn(before, id);
	const after = { ...before, [id]: { count: (known?.count ?? 0) + 1, best: size } };
	const finished =
		known === undefined ? CATCH_SETS.find((set) => set.ids.includes(id) && setDone(set, after)) : undefined;
	return {
		size,
		first: known === undefined,
		best: known !== undefined && size > known.best,
		...(finished === undefined ? {} : { finished }),
	};
}
