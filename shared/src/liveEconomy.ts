import { z } from "zod";

export const LIVE_ECONOMY = {
	/** Most members the table lists, richest first; Discord answers for at most this many at once. */
	people: 100,
	/** Most rows in any one of the breakdowns. */
	rows: 15,
	/** Below this many accounts a server's total is nearly one member's balance, so its history is not kept or shown. */
	leastAccounts: 5,
	/** How long hourly totals are kept: the longest window and a day. */
	keepDays: 31,
	/** How often an open page asks again. */
	refreshMs: 30_000,
} as const;

export const GROWTH_WINDOWS = ["day", "week", "month"] as const;

export type GrowthWindow = (typeof GROWTH_WINDOWS)[number];

/** How many points each window draws, and how many hours each one covers. */
export const GROWTH_STEPS: Record<GrowthWindow, { points: number; hours: number }> = {
	day: { points: 24, hours: 1 },
	week: { points: 28, hours: 6 },
	month: { points: 30, hours: 24 },
};

export const liveEconomyQuery = z.object({ window: z.enum(GROWTH_WINDOWS).default("week") });

export interface LiveFigures {
	wallet: number;
	bank: number;
	/** What the bot keeps for members: stakes, pots and payments on their way. */
	held: number;
	property: number;
	accounts: number;
	average: number;
	/** Half the accounts hold more than this. */
	median: number;
	/** What the ten richest hold of every wallet and bank, from 0 to 1. */
	topTenShare: number;
	activeToday: number;
	activeWeek: number;
}

export interface GrowthPoint {
	/** When the step ends, as an ISO time; the last one is now. */
	at: string;
	/** Every wallet and bank at the last count in the step; null when nobody counted. */
	value: number | null;
}

export interface LivePerson {
	userId: string;
	displayName: string;
	avatarUrl: string | null;
	inGuild: boolean;
	wallet: number;
	bank: number;
	property: number;
	/** Null without a job. */
	job: string | null;
	/** Their part of every wallet and bank, from 0 to 1. */
	share: number;
}

/** One kind of thing and how many there are of it. */
export interface LiveTally {
	id: string;
	name: string;
	count: number;
}

export interface LiveRecord {
	shifts: number;
	fishing: number;
	hunting: number;
	scouting: number;
	catches: number;
	quests: number;
	achievements: number;
	robberies: { won: number; lost: number };
	/** Counted once for each member of a crew. */
	heists: { won: number; lost: number };
}

/** What one source paid out or took in a day, always above zero unless a correction outweighed it. */
export interface LiveSource {
	source: string;
	amount: number;
}

/** One finished UTC day's money, added up for the whole server. */
export interface LiveDay {
	day: string;
	/** New mesos. */
	earned: number;
	/** Mesos gone for good. */
	spent: number;
	/** Mesos that went from one member to another. */
	between: number;
	/** What `earned` and `spent` are made of, largest first; both empty in a server with too few accounts. */
	earnedFrom: LiveSource[];
	spentOn: LiveSource[];
}

export interface LiveEconomy {
	window: GrowthWindow;
	/** The UTC day this economy last started again; null when it never did. */
	openedOn: string | null;
	now: LiveFigures;
	/** Empty in a server with too few accounts. */
	growth: GrowthPoint[];
	people: LivePerson[];
	/** Everybody with a job, by job; the rest are `jobless`. */
	jobs: LiveTally[];
	jobless: number;
	houses: LiveTally[];
	businesses: LiveTally[];
	pets: LiveTally[];
	catches: LiveTally[];
	record: LiveRecord;
	/** The finished days among the last thirty that were recorded, oldest first. */
	daily: LiveDay[];
}
