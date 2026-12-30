import { PLANTATION, STARTER_ROD_USES } from "@config/constants";
import { type BagStack, type InventoryItem } from "@database/models/economy.schema";
import { luckFactor } from "@lib/economy/luck.util";
import { atRate } from "@testify/shared";

/** Fishing, hunting and scouting as pure data: the tables, the tools and the rolls, with the random number passed in. */

export type Rarity = "junk" | "common" | "uncommon" | "rare" | "epic" | "legendary";

export type Activity = "fish" | "hunt";

export interface Catch {
	id: string;
	name: string;
	emoji: string;
	rarity: Rarity;
	/** What one sells for before the server's gather rate. */
	price: number;
	/** The smallest and biggest one can be, in `unit`. */
	size: readonly [number, number];
	unit: "cm" | "kg";
}

export interface TableRow {
	id: string;
	weight: number;
}

export const CATCHES: readonly Catch[] = [
	{ id: "old_boot", name: "Old Boot", emoji: "🥾", rarity: "junk", price: 5, size: [24, 48], unit: "cm" },
	{ id: "tin_can", name: "Tin Can", emoji: "🥫", rarity: "junk", price: 8, size: [6, 18], unit: "cm" },
	{ id: "sardine", name: "Sardine", emoji: "🐟", rarity: "common", price: 60, size: [12, 26], unit: "cm" },
	{ id: "mackerel", name: "Mackerel", emoji: "🐟", rarity: "common", price: 90, size: [25, 60], unit: "cm" },
	{ id: "salmon", name: "Salmon", emoji: "🐠", rarity: "uncommon", price: 150, size: [45, 150], unit: "cm" },
	{ id: "tuna", name: "Tuna", emoji: "🐡", rarity: "rare", price: 350, size: [80, 300], unit: "cm" },
	{ id: "swordfish", name: "Swordfish", emoji: "🗡️", rarity: "epic", price: 700, size: [150, 430], unit: "cm" },
	{ id: "golden_koi", name: "Golden Koi", emoji: "✨", rarity: "legendary", price: 1_500, size: [30, 110], unit: "cm" },
	{ id: "broken_antler", name: "Broken Antler", emoji: "🦴", rarity: "junk", price: 20, size: [10, 90], unit: "cm" },
	{ id: "rabbit", name: "Rabbit", emoji: "🐇", rarity: "common", price: 180, size: [1, 5], unit: "kg" },
	{ id: "pheasant", name: "Pheasant", emoji: "🐦", rarity: "common", price: 250, size: [1, 3], unit: "kg" },
	{ id: "wild_boar", name: "Wild Boar", emoji: "🐗", rarity: "uncommon", price: 450, size: [50, 200], unit: "kg" },
	{ id: "deer", name: "Deer", emoji: "🦌", rarity: "rare", price: 700, size: [40, 160], unit: "kg" },
	{ id: "elk", name: "Elk", emoji: "🫎", rarity: "epic", price: 1_000, size: [200, 600], unit: "kg" },
	{ id: "white_stag", name: "White Stag", emoji: "🤍", rarity: "legendary", price: 2_500, size: [90, 300], unit: "kg" },
	{ id: "perch", name: "Perch", emoji: "🐟", rarity: "common", price: 100, size: [15, 40], unit: "cm" },
	{ id: "roach", name: "Roach", emoji: "🐟", rarity: "common", price: 150, size: [15, 35], unit: "cm" },
	{ id: "tench", name: "Tench", emoji: "🐠", rarity: "uncommon", price: 220, size: [25, 60], unit: "cm" },
	{ id: "rudd", name: "Rudd", emoji: "🐠", rarity: "uncommon", price: 220, size: [20, 45], unit: "cm" },
	{ id: "eel", name: "Eel", emoji: "🐍", rarity: "uncommon", price: 220, size: [40, 120], unit: "cm" },
	{ id: "mirror_carp", name: "Mirror Carp", emoji: "🪞", rarity: "epic", price: 520, size: [40, 100], unit: "cm" },
	{ id: "grayling", name: "Grayling", emoji: "🐟", rarity: "common", price: 90, size: [20, 50], unit: "cm" },
	{ id: "trout", name: "Trout", emoji: "🐟", rarity: "common", price: 130, size: [25, 70], unit: "cm" },
	{ id: "chub", name: "Chub", emoji: "🐠", rarity: "uncommon", price: 260, size: [25, 60], unit: "cm" },
	{ id: "dace", name: "Dace", emoji: "🐠", rarity: "uncommon", price: 260, size: [15, 30], unit: "cm" },
	{ id: "barbel", name: "Barbel", emoji: "🐠", rarity: "uncommon", price: 260, size: [40, 90], unit: "cm" },
	{ id: "pike", name: "Pike", emoji: "🐊", rarity: "rare", price: 450, size: [50, 130], unit: "cm" },
	{ id: "sturgeon", name: "Sturgeon", emoji: "👑", rarity: "legendary", price: 1_100, size: [120, 350], unit: "cm" },
	{ id: "herring", name: "Herring", emoji: "🐟", rarity: "common", price: 50, size: [15, 40], unit: "cm" },
	{ id: "squid", name: "Squid", emoji: "🦑", rarity: "common", price: 80, size: [20, 90], unit: "cm" },
	{ id: "sea_bass", name: "Sea Bass", emoji: "🐡", rarity: "rare", price: 300, size: [35, 100], unit: "cm" },
	{ id: "red_snapper", name: "Red Snapper", emoji: "🐡", rarity: "rare", price: 300, size: [30, 90], unit: "cm" },
	{ id: "anglerfish", name: "Anglerfish", emoji: "🔦", rarity: "rare", price: 300, size: [20, 110], unit: "cm" },
	{ id: "marlin", name: "Marlin", emoji: "🗡️", rarity: "epic", price: 900, size: [200, 480], unit: "cm" },
	{ id: "oarfish", name: "Oarfish", emoji: "🐉", rarity: "legendary", price: 3_000, size: [300, 900], unit: "cm" },
];

const BY_ID = new Map(CATCHES.map((entry) => [entry.id, entry]));

export function findCatch(id: string): Catch | undefined {
	return BY_ID.get(id);
}

/** Each table's weights add up to 100, so a weight reads as a percentage. */
export const LOOT_TABLES = {
	rod: [
		{ id: "old_boot", weight: 15 },
		{ id: "tin_can", weight: 10 },
		{ id: "sardine", weight: 30 },
		{ id: "mackerel", weight: 20 },
		{ id: "salmon", weight: 12 },
		{ id: "tuna", weight: 8 },
		{ id: "swordfish", weight: 4 },
		{ id: "golden_koi", weight: 1 },
	],
	carbon: [
		{ id: "old_boot", weight: 5 },
		{ id: "tin_can", weight: 5 },
		{ id: "sardine", weight: 25 },
		{ id: "mackerel", weight: 22 },
		{ id: "salmon", weight: 18 },
		{ id: "tuna", weight: 14 },
		{ id: "swordfish", weight: 8 },
		{ id: "golden_koi", weight: 3 },
	],
	rifle: [
		{ id: "broken_antler", weight: 15 },
		{ id: "rabbit", weight: 30 },
		{ id: "pheasant", weight: 20 },
		{ id: "wild_boar", weight: 15 },
		{ id: "deer", weight: 12 },
		{ id: "elk", weight: 6 },
		{ id: "white_stag", weight: 2 },
	],
} as const satisfies Record<string, readonly TableRow[]>;

export type LootTable = keyof typeof LOOT_TABLES;

export interface Tool {
	itemId: string;
	activity: Activity;
	uses: number;
	table: LootTable;
}

/** Best first, so a cast reaches for the better rod when both are held. */
export const TOOLS: readonly Tool[] = [
	{ itemId: "carbon_rod", activity: "fish", uses: 200, table: "carbon" },
	{ itemId: "fishing_rod", activity: "fish", uses: 60, table: "rod" },
	{ itemId: "starter_rod", activity: "fish", uses: STARTER_ROD_USES, table: "rod" },
	{ itemId: "hunting_rifle", activity: "hunt", uses: 40, table: "rifle" },
];

export function findTool(itemId: string): Tool | undefined {
	return TOOLS.find((tool) => tool.itemId === itemId);
}

/** The best tool held for an activity, or none. */
export function toolFor(inventory: readonly InventoryItem[], activity: Activity): Tool | undefined {
	return TOOLS.find(
		(tool) => tool.activity === activity && inventory.some((item) => item.itemId === tool.itemId && item.quantity > 0),
	);
}

/** Uses left on the tool in hand, which is the tool's full count until it is first used. */
export function usesLeft(item: Pick<InventoryItem, "itemId" | "uses">): number | undefined {
	const tool = findTool(item.itemId);
	if (!tool) return undefined;
	return typeof item.uses === "number" && item.uses > 0 ? item.uses : tool.uses;
}

/** What luck makes likelier. */
const LUCKY_RARITIES: ReadonlySet<Rarity> = new Set(["uncommon", "rare", "epic", "legendary"]);

/** The rows a cast rolls on; bait leaves the junk out, and luck weighs the better catches up. */
export function rowsOf(table: LootTable | readonly TableRow[], baited = false, luck = 0): readonly TableRow[] {
	const rows: readonly TableRow[] = typeof table === "string" ? LOOT_TABLES[table] : table;
	const left = baited ? rows.filter((row) => findCatch(row.id)?.rarity !== "junk") : rows;
	if (luck <= 0) return left;
	return left.map((row) =>
		LUCKY_RARITIES.has(findCatch(row.id)?.rarity ?? "junk")
			? { id: row.id, weight: row.weight * luckFactor(luck) }
			: row,
	);
}

/** Picks a row by weight from `roll` in [0, 1). */
export function rollCatch(table: LootTable | readonly TableRow[], roll: number, baited = false, luck = 0): Catch {
	const rows = rowsOf(table, baited, luck);
	const total = rows.reduce((sum, row) => sum + row.weight, 0);
	let left = Math.min(Math.max(roll, 0), 0.999_999) * total;

	for (const row of rows) {
		left -= row.weight;
		if (left < 0) return findCatch(row.id)!;
	}
	return findCatch(rows[rows.length - 1]?.id ?? "")!;
}

/** What one use of a table is worth on average, before the gather rate. */
export function expectedValue(table: LootTable | readonly TableRow[], baited = false, luck = 0): number {
	const rows = rowsOf(table, baited, luck);
	const total = rows.reduce((sum, row) => sum + row.weight, 0);
	return rows.reduce((sum, row) => sum + ((findCatch(row.id)?.price ?? 0) * row.weight) / total, 0);
}

/** The most kinds of catch a bag holds at once. */
export const BAG_STACKS = 50;

/** What a bag sells for at a server's gather rate. */
export function bagValue(bag: readonly BagStack[], gatherRate: number): number {
	return bag.reduce((sum, stack) => sum + stackValue(stack, gatherRate), 0);
}

export function stackValue(stack: BagStack, gatherRate: number): number {
	const found = findCatch(stack.itemId);
	if (!found || stack.quantity <= 0) return 0;
	return atRate(found.price * stack.quantity, gatherRate);
}

/** Only stacks of catches the bot still knows, with something in them. */
export function heldStacks(bag: readonly BagStack[] | undefined): BagStack[] {
	return (bag ?? []).filter((stack) => stack.quantity > 0 && findCatch(stack.itemId) !== undefined);
}

export type ScoutRisk = "safe" | "steady" | "wild";

export interface ScoutPlace {
	id: string;
	name: string;
	emoji: string;
	/** `secret` is the plantation, which has odds of its own. */
	risk: ScoutRisk | "secret";
}

type OrdinaryPlace = ScoutPlace & { risk: ScoutRisk };

export const SCOUT_PLACES: readonly OrdinaryPlace[] = [
	{ id: "park", name: "the park", emoji: "🌳", risk: "safe" },
	{ id: "market", name: "the market square", emoji: "🧺", risk: "safe" },
	{ id: "riverbank", name: "the riverbank", emoji: "🏞️", risk: "steady" },
	{ id: "attic", name: "a dusty attic", emoji: "🕸️", risk: "steady" },
	{ id: "pier", name: "the old pier", emoji: "⚓", risk: "wild" },
	{ id: "mine", name: "an abandoned mine", emoji: "⛏️", risk: "wild" },
];

/** The very rare fourth place, which no trip offers without its own roll. */
export const PLANTATION_PLACE: ScoutPlace = {
	id: "plantation",
	name: PLANTATION.name,
	emoji: "🥭",
	risk: "secret",
};

export type ScoutFind = "padlock" | "bait";

export interface ScoutOutcome {
	coins: number;
	find?: ScoutFind;
}

/** Every risk is worth about the same on average; a wilder place only swings further. */
export const SCOUT_ODDS: Record<ScoutRisk, { nothing: number; min: number; max: number; find: number }> = {
	safe: { nothing: 0, min: 35, max: 75, find: 0.08 },
	steady: { nothing: 0.15, min: 30, max: 110, find: 0.12 },
	wild: { nothing: 0.4, min: 40, max: 160, find: 0.18 },
};

/** One place of each risk, in an order the roll decides, and once in a hundred trips the plantation after them. */
export function scoutOffer(roll: () => number): ScoutPlace[] {
	const risks: ScoutRisk[] = ["safe", "steady", "wild"];
	const picks: ScoutPlace[] = risks.map((risk) => {
		const options = SCOUT_PLACES.filter((place) => place.risk === risk);
		return options[Math.floor(roll() * options.length) % options.length]!;
	});
	for (let index = picks.length - 1; index > 0; index -= 1) {
		const other = Math.floor(roll() * (index + 1)) % (index + 1);
		[picks[index], picks[other]] = [picks[other]!, picks[index]!];
	}
	return roll() < PLANTATION.chance ? [...picks, PLANTATION_PLACE] : picks;
}

export function findPlace(id: string): ScoutPlace | undefined {
	return [...SCOUT_PLACES, PLANTATION_PLACE].find((place) => place.id === id);
}

/** What a trip turns up, from three rolls in [0, 1): whether it pays, how much, and whether it finds something. */
export function scoutOutcome(risk: ScoutRisk, rolls: [number, number, number], gatherRate: number): ScoutOutcome {
	const odds = SCOUT_ODDS[risk];
	const coins =
		rolls[0] < odds.nothing ? 0 : atRate(Math.round(odds.min + rolls[1] * (odds.max - odds.min)), gatherRate);
	if (rolls[2] >= odds.find) return { coins };
	return { coins, find: rolls[2] < odds.find / 3 ? "padlock" : "bait" };
}

/** What a trip to a place of this risk pays on average in coins, before the gather rate. */
export function scoutExpectedCoins(risk: ScoutRisk): number {
	const odds = SCOUT_ODDS[risk];
	return (1 - odds.nothing) * ((odds.min + odds.max) / 2);
}

/** How the bait a scout finds is drawn beside its count. */
export const BAIT_EMOJI = "🪱";

/** The tool each activity is named by. */
export const ACTIVITY_EMOJI = { fish: "🎣", hunt: "🏹" } as const;

/** How much bait one find is. */
export const BAIT_PER_FIND = 2;
