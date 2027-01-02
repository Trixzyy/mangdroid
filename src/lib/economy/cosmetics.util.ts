import { type HexColorString } from "discord.js";
import { OPENING, PLANTATION } from "@config/constants";
import { type IconName } from "@config/icons";
import { type EconomyAccount } from "@database/models/economy.schema";
import { CAREER_TITLES } from "@lib/economy/careers.util";
import { CATCH_SETS, setDone } from "@lib/economy/collection.util";
import { JOBS } from "@lib/economy/shop.util";

/** Titles and profile styles: something to spend on, or to earn, that never changes what anything pays. */

type CosmeticSlot = "title" | "style";
type Owner = Pick<EconomyAccount, "cosmetics" | "catchLog" | "prestige" | "careers">;

interface CosmeticBase {
	id: string;
	name: string;
	description: string;
	icon: IconName;
	/** What it costs; absent for one that can only be earned. */
	price?: number;
	/** How it is earned, for one that is not for sale. */
	how?: string;
	/** Left out of the shop until it is theirs, for one of many that belong to somewhere else. */
	hidden?: true;
	/** Whether the account shows it was earned; one granted at the time is in `cosmetics` instead. */
	earned?: (account: Owner) => boolean;
}

interface Title extends CosmeticBase {
	slot: "title";
}

interface Style extends CosmeticBase {
	slot: "style";
	colour: HexColorString;
}

export type Cosmetic = Title | Style;

/** Granted with a share of the weekly goal. */
export const GOAL_TITLE = "team_player";
/** Granted for digging up Mango's Stash, or after enough scouting trips. */
export const STASH_TITLE = "stash_finder";
/** Granted for reaching the plantation, and secret until somebody has it. Accounts store the id, so a rename leaves it alone. */
export const VISIT_TITLE = "uninvited_guest";

/** Titles given for one moment, which nothing else on the account shows; a reset gives them back. */
export const MOMENT_TITLES: readonly string[] = [GOAL_TITLE, STASH_TITLE, VISIT_TITLE];

/** The title each finished set earns, by the set's id. */
export const SET_TITLES: Readonly<Record<string, string>> = {
	fish: "fish_whisperer",
	game: "trail_legend",
	junk: "bin_inspector",
	spots: "master_angler",
};
/** The title a prestige earns, by the level reached. */
export const PRESTIGE_TITLES: Readonly<Record<number, string>> = {
	1: "started_over",
	10: "ten_times_round",
};

const finished =
	(setId: string) =>
	(account: Owner): boolean => {
		const set = CATCH_SETS.find((entry) => entry.id === setId);
		return set !== undefined && setDone(set, account.catchLog);
	};

const prestiged =
	(level: number) =>
	(account: Owner): boolean =>
		(account.prestige ?? 0) >= level;

const TITLES: readonly Omit<Title, "slot">[] = [
	{
		id: "fruit_picker",
		name: "Fruit Picker",
		description: "For somebody who has just arrived and already smells of mango.",
		icon: "mango",
		price: 2_500,
	},
	{
		id: "snack_expert",
		name: "Snack Expert",
		description: "You know what is in every cupboard.",
		icon: "cake",
		price: 7_500,
	},
	{
		id: "professional_napper",
		name: "Professional Napper",
		description: "Fully qualified. Do not disturb.",
		icon: "pause",
		price: 15_000,
	},
	{
		id: "certified_fluffball",
		name: "Certified Fluffball",
		description: "It comes with paperwork and everything.",
		icon: "verified",
		price: 40_000,
	},
	{
		id: "big_spender",
		name: "Big Spender",
		description: "You bought a title that says you buy things.",
		icon: "moneybag",
		price: 150_000,
	},
	{
		id: "mango_royalty",
		name: "Mango Royalty",
		description: "Mango bows when you walk in. Then he checks your pockets.",
		icon: "crown",
		price: 750_000,
	},
	{
		id: GOAL_TITLE,
		name: "Team Player",
		description: "You helped the server reach a weekly goal.",
		icon: "flag",
		how: "claim a share of a weekly goal in `/quests`",
	},
	{
		id: STASH_TITLE,
		name: "Stash Finder",
		description: "You dug up what Mango thought was safe.",
		icon: "search",
		how: `go on ${String(PLANTATION.titleTrips)} scouting trips, or dig up Mango's hidden stash on one of them`,
	},
	{
		id: VISIT_TITLE,
		name: "Trespasser",
		description: "There is no such place, and you were never there. Mango will deny everything.",
		icon: "lock",
		how: "be somewhere you should not have been",
		hidden: true,
	},
	{
		id: "fish_whisperer",
		name: "Fish Whisperer",
		description: "Every fish there is has met you.",
		icon: "star",
		how: "finish the Fishing collection",
		earned: finished("fish"),
	},
	{
		id: "trail_legend",
		name: "Trail Legend",
		description: "Nothing in the woods is new to you.",
		icon: "target",
		how: "finish the Hunting collection",
		earned: finished("game"),
	},
	{
		id: "master_angler",
		name: "Master Angler",
		description: "Pond, river or open sea, at any hour. They all know your boat.",
		icon: "globe",
		how: "finish the Angler's collection",
		earned: finished("spots"),
	},
	{
		id: "bin_inspector",
		name: "Bin Inspector",
		description: "Somebody had to, and you did it thoroughly.",
		icon: "trash",
		how: "finish the Junk collection",
		earned: finished("junk"),
	},
	{
		id: "started_over",
		name: "Started Over",
		description: "You gave it all up once, on purpose.",
		icon: "refresh",
		how: "reach prestige 1",
		earned: prestiged(1),
	},
	{
		id: "ten_times_round",
		name: "Ten Times Round",
		description: "There is no higher prestige than yours.",
		icon: "trophy",
		how: "reach prestige 10",
		earned: prestiged(10),
	},
	{
		id: OPENING.returningTitle,
		name: "Old Money",
		description: "You were rich before everybody started again. Ask anybody.",
		icon: "bank",
		how: "have had an account before everybody started again",
		hidden: true,
	},
	{
		id: OPENING.firstWeekTitle,
		name: "Day One",
		description: "You were here when it all began.",
		icon: "flag",
		how: "play in the first week",
		hidden: true,
	},
];

/** A profession's titles, shown on its own page in the shop until they are earned. */
const careerTitles = (): Omit<Title, "slot">[] =>
	JOBS.flatMap((job) =>
		(CAREER_TITLES[job.id] ?? []).map(({ id, name, at }) => ({
			id,
			name,
			description: `For ${String(at)} shifts as a ${job.name}.`,
			icon: "briefcase" as const,
			how: `work ${String(at)} shifts as a ${job.name}`,
			hidden: true as const,
			earned: (account: Owner) => (account.careers?.[job.id] ?? 0) >= at,
		})),
	);

const STYLES: readonly Omit<Style, "slot">[] = [
	{
		id: "leaf",
		name: "Leaf",
		description: "Fresh green, like the top of the tree.",
		icon: "swatch_leaf",
		price: 5_000,
		colour: "#4caf50",
	},
	{
		id: "lagoon",
		name: "Lagoon",
		description: "The blue of somewhere warm.",
		icon: "swatch_lagoon",
		price: 10_000,
		colour: "#18a7c9",
	},
	{
		id: "berry",
		name: "Berry",
		description: "Pink, and proud of it.",
		icon: "swatch_berry",
		price: 20_000,
		colour: "#e0508c",
	},
	{
		id: "dusk",
		name: "Dusk",
		description: "Purple, for people who are up late.",
		icon: "swatch_dusk",
		price: 35_000,
		colour: "#7a5cd6",
	},
	{
		id: "ember",
		name: "Ember",
		description: "The red of a fire that is nearly out.",
		icon: "swatch_ember",
		price: 75_000,
		colour: "#d1432b",
	},
	{
		id: "gilded",
		name: "Gilded",
		description: "Gold. You can tell what it cost.",
		icon: "swatch_gilded",
		price: 500_000,
		colour: "#d9a520",
	},
];

export const COSMETICS: readonly Cosmetic[] = [
	...[...TITLES, ...careerTitles()].map((entry) => ({ ...entry, slot: "title" as const })),
	...STYLES.map((entry) => ({ ...entry, slot: "style" as const })),
];

export function findCosmetic(id: string | null | undefined, slot?: CosmeticSlot): Cosmetic | undefined {
	return COSMETICS.find((entry) => entry.id === id && (slot === undefined || entry.slot === slot));
}

export function ownsCosmetic(account: Owner, cosmetic: Cosmetic): boolean {
	return (account.cosmetics ?? []).includes(cosmetic.id) || cosmetic.earned?.(account) === true;
}

export interface WornLook {
	title?: string;
	icon?: IconName;
	colour?: HexColorString;
}

/** What somebody chose to wear, as it shows on their profile and stats; nothing for what they no longer have. */
export function wornLook(account: Owner & Pick<EconomyAccount, "title" | "style">): WornLook {
	const title = findCosmetic(account.title, "title");
	const style = findCosmetic(account.style, "style");
	return {
		...(title !== undefined && ownsCosmetic(account, title) ? { title: title.name, icon: title.icon } : {}),
		...(style?.slot === "style" && ownsCosmetic(account, style) ? { colour: style.colour } : {}),
	};
}
