import type { Coffee } from "./schedule";

/**
 * The sets of rules that are compared. Whatever the bot already does is read from its own functions; only what is still
 * planned is written down here, and each pull request that builds a part should make this file read the real thing.
 */

export interface Rules {
	name: string;
	/** Mesos an hour, written out so that "today" stays today once the bot changes. */
	income: { mansion: number; tech_company: number };
	/** An hour of protection after a robbery, and a fine of at least 250. */
	robbery: boolean;
	/** Businesses count towards a prestige. */
	businessesCount: boolean;
	/** The 5% a level also covers houses, businesses and daily quests. */
	widePrestige: boolean;
	doctorShifts: number;
	steps: boolean;
	careers: boolean;
	facilities: boolean;
	coffee: "shorter" | "early";
	contracts: boolean;
}

const TODAY: Rules = {
	name: "Today's rules",
	income: { mansion: 900, tech_company: 1700 },
	robbery: false,
	businessesCount: false,
	widePrestige: false,
	doctorShifts: 0,
	steps: false,
	careers: false,
	facilities: false,
	coffee: "shorter",
	contracts: false,
};

const APPROVED: Rules = {
	...TODAY,
	name: "Approved rules, Option C",
	income: { mansion: 700, tech_company: 1300 },
	robbery: true,
	businessesCount: true,
	widePrestige: true,
	doctorShifts: 10,
};

const LAUNCH: Rules = {
	...APPROVED,
	name: "Launch: approved rules and all four features",
	steps: true,
	careers: true,
	facilities: true,
	contracts: true,
};

export const RULES = {
	today: TODAY,
	approved: APPROVED,
	launch: LAUNCH,
	launchEarly: { ...LAUNCH, name: "Launch, with the Coffee break instead", coffee: "early" },
	optionA: { ...LAUNCH, name: "Launch, with prestige Option A", widePrestige: false },
	noSteps: { ...LAUNCH, name: "Launch without First steps", steps: false },
	noCareers: { ...LAUNCH, name: "Launch without Careers", careers: false },
	noFacilities: { ...LAUNCH, name: "Launch without facilities", facilities: false },
	noContracts: { ...LAUNCH, name: "Launch without contracts", contracts: false },
} as const satisfies Record<string, Rules>;

export type RulesName = keyof typeof RULES;

/** Planned: what each facility costs, first level then second. */
export const FACILITY_PRICES: Record<string, readonly [number, number]> = {
	coffee_shop: [15_000, 30_000],
	restaurant: [10_000, 20_000],
	supermarket: [15_000, 30_000],
	tech_company: [50_000, 100_000],
};

const COFFEE = {
	shorter: [
		{ kind: "shorter", share: 0.05 },
		{ kind: "shorter", share: 0.1 },
	],
	early: [
		{ kind: "early", minutes: 30 },
		{ kind: "early", minutes: 60 },
	],
} as const satisfies Record<Rules["coffee"], readonly Coffee[]>;

export function coffeeFor(rules: Rules, level: number): Coffee {
	return rules.facilities && level > 0 ? COFFEE[rules.coffee][level - 1]! : null;
}

/** Off everything in Items, for each level of the Supermarket. */
export const SUPERMARKET_SHARE = 0.1;

/** Planned: base pay and the average extra a task adds to it. */
export const PROFESSIONS = {
	delivery_driver: { pay: 400, extra: 0.4, chance: 0.5 },
	programmer: { pay: 800, extra: 0.75, chance: "answersRight" },
	ranger: { pay: 1250, extra: 0, chance: 0 },
	mechanic: { pay: 1300, extra: 0, chance: 0 },
	doctor: { pay: 1500, extra: 0.1, chance: "answersRight" },
} as const;
export type Profession = keyof typeof PROFESSIONS;

/** Planned: one kit a shift, three held, and never more given back over a tool's life than it had when new. */
export const KITS = { held: 3, uses: { rod: 10, carbon: 10, rifle: 3 } } as const;

/** Planned: 1,000 mesos over eight milestones; the starter rod is counted, the bait and the Padlock are not. */
export const STEPS = { daily: 100, work: 100, sale: 150, bank: 150, profession: 500, rodCasts: 15 } as const;

export const CONTRACT = {
	days: 3,
	/** Each part is this share of what the server did in an average three days of the last fortnight. */
	share: 0.6,
	history: 14,
	/** One account fills at most this share of a part. */
	cap: 0.25,
	/** Actions of your own that counted before you are paid. */
	minimum: 3,
	reward: 750,
	/** Shifts in a named profession before an action counts double. */
	expertShifts: 25,
	/** Fewer active people than this in the last fortnight, and no contract opens. */
	leastPeople: 4,
} as const;

export const ACTIVITIES = ["work", "fish", "hunt", "scout", "quest"] as const;
export type Activity = (typeof ACTIVITIES)[number];

/** The smallest a part can be, which is also what the first contracts after a reset ask for. Multiples of four. */
export const LEAST: Record<Activity, number> = { work: 12, fish: 12, hunt: 8, scout: 12, quest: 4 };

export const CONTRACTS: readonly { parts: readonly Activity[]; professions: readonly Profession[] }[] = [
	{ parts: ["fish", "work", "scout"], professions: ["ranger", "delivery_driver"] },
	{ parts: ["hunt", "work", "quest"], professions: ["mechanic", "doctor"] },
	{ parts: ["scout", "work", "fish"], professions: ["ranger", "programmer"] },
	{ parts: ["work", "quest", "scout"], professions: ["doctor", "delivery_driver"] },
];
