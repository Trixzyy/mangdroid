import { LUCK } from "@config/constants";

/** One luck score for fishing and hunting, and nothing else: never work, the daily, robbing, bounties or the lottery. */

/** Everything that adds luck, added up and capped, so no pile of drinks or finds passes the ceiling. */
export function luckOf(...sources: (number | undefined)[]): number {
	const sum = sources.reduce<number>((total, luck) => total + Math.max(0, luck ?? 0), 0);
	return Math.min(LUCK.cap, sum);
}

/** What the weight of an uncommon or better catch is multiplied by. */
export function luckFactor(luck: number): number {
	return 1 + luckOf(luck) / 100;
}

interface LuckItem {
	itemId: string;
	luck: number;
	uses: number;
}

/** The items that add luck when used. */
export const LUCK_ITEMS: readonly LuckItem[] = [
	{ itemId: "mango_smoothie", luck: LUCK.smoothie.luck, uses: LUCK.smoothie.uses },
	{ itemId: "golden_mango", luck: LUCK.goldenMango.luck, uses: LUCK.goldenMango.uses },
];

export function findLuckItem(itemId: string): LuckItem | undefined {
	return LUCK_ITEMS.find((item) => item.itemId === itemId);
}
