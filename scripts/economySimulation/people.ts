import { between, stream } from "./random";

export const GROUPS = ["heavy", "regular", "occasional", "inactive"] as const;
export type Group = (typeof GROUPS)[number];
export type PlayingGroup = Exclude<Group, "inactive">;

interface Habits {
	/** People in the group. */
	size: number;
	/** The share of days they play at all. */
	active: number;
	/** Everything below is an average for one day they play. */
	daily: number;
	shifts: number;
	beg: number;
	rob: number;
	fish: number;
	hunt: number;
	scout: number;
	heist: number;
	quests: number;
	/** MEASURED only roughly: the share of their money they keep in the bank. */
	banked: number;
}

/**
 * MEASURED on the release server from 18 to 28 December 2026, as totals for each group. 54 people, and never multiplied:
 * a small server is a noisy one, and that noise is part of the answer.
 */
export const POPULATION: Record<Group, Habits> = {
	heavy: {
		size: 8,
		active: 0.86,
		daily: 0.72,
		shifts: 2.61,
		beg: 0.69,
		rob: 1.95,
		fish: 4.19,
		hunt: 3.83,
		scout: 4,
		heist: 2.55,
		quests: 1.22,
		banked: 0.9,
	},
	regular: {
		size: 8,
		active: 0.8,
		daily: 0.31,
		shifts: 1.25,
		beg: 0.29,
		rob: 1.14,
		fish: 0.15,
		hunt: 0.03,
		scout: 0.09,
		heist: 1.2,
		quests: 0.09,
		banked: 0.9,
	},
	occasional: {
		size: 23,
		active: 0.17,
		daily: 0.34,
		shifts: 0.34,
		beg: 0.29,
		rob: 0.49,
		fish: 0.05,
		hunt: 0.02,
		scout: 0.12,
		heist: 0.34,
		quests: 0,
		banked: 0.2,
	},
	inactive: {
		size: 15,
		active: 0,
		daily: 0,
		shifts: 0,
		beg: 0,
		rob: 0,
		fish: 0,
		hunt: 0,
		scout: 0,
		heist: 0,
		quests: 0,
		banked: 0,
	},
};

/** ASSUMED: nobody has measured these, so each seed draws its own from the range and keeps it for every set of rules. */
export const ASSUMED = {
	/** Heavy and regular players willing to prestige once they can. */
	prestiges: [0.1, 0.7],
	/** How busy the server is, against December. */
	activity: [0.75, 1.35],
	/** Owners who like facilities enough to buy one. */
	likesFacilities: [0.15, 0.9],
	/** The chance, each day played, of putting spare money into property. */
	buysProperty: [0.1, 0.35],
	/** Job tasks answered correctly. */
	answersRight: [0.4, 0.95],
	/** People who follow First steps. */
	followsSteps: [0.5, 1],
	/** Heavy players who pick Doctor when they can choose. */
	picksDoctor: [0.3, 0.7],
	/** The chance a Mechanic offers a spare kit to somebody else on a given day. */
	helpsOthers: [0.1, 0.6],
} as const satisfies Record<string, readonly [number, number]>;

export type Assumptions = Record<keyof typeof ASSUMED, number>;

export function drawAssumptions(seed: number, fixed: Partial<Assumptions> = {}): Assumptions {
	const drawn = Object.entries(ASSUMED).map(([name, [low, high]]) => [
		name,
		between(stream(seed, "assumed", name), low, high),
	]);
	return { ...(Object.fromEntries(drawn) as Assumptions), ...fixed };
}

/** What stays true of one person for the whole run. */
export interface Temperament {
	group: Group;
	willPrestige: boolean;
	likesFacilities: boolean;
	followsSteps: boolean;
	/** A number from 0 to 1 that decides which profession they choose. */
	profession: number;
}

/** How many people of each group a made-up server has; the measured one unless another is given. */
export type Sizes = Record<Group, number>;

export function castOf(seed: number, assumed: Assumptions, sizes?: Sizes): Temperament[] {
	return GROUPS.flatMap((group) =>
		Array.from({ length: sizes?.[group] ?? POPULATION[group].size }, (_, index) => {
			const roll = stream(seed, "person", group, index);
			return {
				group,
				willPrestige: roll() < assumed.prestiges,
				likesFacilities: roll() < assumed.likesFacilities,
				followsSteps: roll() < assumed.followsSteps,
				profession: roll(),
			};
		}),
	);
}
