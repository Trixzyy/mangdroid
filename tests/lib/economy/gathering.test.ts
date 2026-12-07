import { type EconomyAccount } from "@database/models/economy.schema";
import {
	bagValue,
	CATCHES,
	expectedValue,
	heldStacks,
	LOOT_TABLES,
	rollCatch,
	SCOUT_PLACES,
	scoutExpectedCoins,
	scoutOffer,
	scoutOutcome,
	TOOLS,
	toolFor,
	usesLeft,
} from "@lib/economy/gathering.util";
import { bagScreen, scoutScreen } from "@lib/economy/gatherScreen.util";
import { inventoryScreen } from "@lib/economy/inventoryScreen.util";
import { findShopItem } from "@lib/economy/shop.util";
import { buttonsOf, customIdsOf, textOf } from "@tests/helpers/containers";

const OWNER = "100000000000000001";

describe("the loot tables", () => {
	/** A weight reads as a percentage only while each table adds up to 100, and every row must name a real catch. */
	it("adds up to 100 and names only known catches", () => {
		const problems = Object.entries(LOOT_TABLES).flatMap(([name, rows]) => [
			...(rows.reduce((sum, row) => sum + row.weight, 0) === 100 ? [] : [`${name} does not add up to 100`]),
			...rows.filter((row) => !CATCHES.some((entry) => entry.id === row.id)).map((row) => `${name}: ${row.id}`),
		]);
		expect(problems).toEqual([]);
	});

	/** Pinned so a change to a weight or a price shows what it does to the plan's numbers (§4 of the economy note). */
	it("pays every tool back well within its life, and leaves the Carbon Rod ahead after wear", () => {
		const rod = expectedValue("rod");
		const carbon = expectedValue("carbon");
		const rifle = expectedValue("rifle");

		expect(Math.round(rod)).toBe(127);
		expect(Math.round(carbon)).toBe(212);
		expect(Math.round(rifle)).toBe(369);
		for (const tool of TOOLS) {
			const price = findShopItem(tool.itemId)?.price ?? 0;
			const payback = price / expectedValue(tool.table);
			expect(payback).toBeLessThan(tool.uses * 0.6);
		}
		const net = (itemId: string): number => {
			const tool = TOOLS.find((entry) => entry.itemId === itemId);
			return tool ? expectedValue(tool.table) - (findShopItem(itemId)?.price ?? 0) / tool.uses : 0;
		};
		expect(net("carbon_rod")).toBeGreaterThan(net("fishing_rod"));
	});

	it("rolls the lowest row at 0 and the last row at the top, and bait skips the junk", () => {
		expect(rollCatch("rod", 0).rarity).toBe("junk");
		expect(rollCatch("rod", 0.9999).id).toBe("golden_koi");
		expect(rollCatch("rod", 0, true).rarity).not.toBe("junk");
		expect(rollCatch("rod", 5).id).toBe("golden_koi");
		expect(expectedValue("rod", true)).toBeGreaterThan(expectedValue("rod"));
	});
});

describe("tools", () => {
	const holding = (...itemIds: string[]): EconomyAccount["inventory"] =>
		itemIds.map((itemId) => ({ itemId, name: itemId, emoji: "🎣", quantity: 1, purchasedAt: new Date(0) }));

	it("reaches for the better rod, and finds none for an empty or used-up hand", () => {
		expect(toolFor(holding("fishing_rod", "carbon_rod"), "fish")?.itemId).toBe("carbon_rod");
		expect(toolFor(holding("fishing_rod"), "hunt")).toBeUndefined();
		expect(toolFor([{ ...holding("hunting_rifle")[0]!, quantity: 0 }], "hunt")).toBeUndefined();
	});

	/** A rod bought before tools wore out carries no count, and must read as a fresh one. */
	it("reads a tool with no count as fresh, and anything else as not a tool", () => {
		expect(usesLeft({ itemId: "fishing_rod" })).toBe(60);
		expect(usesLeft({ itemId: "fishing_rod", uses: 12 })).toBe(12);
		expect(usesLeft({ itemId: "laptop" })).toBeUndefined();
	});
});

describe("the bag", () => {
	it("values only real stacks at the server's rate, never below one coin", () => {
		const bag = [
			{ itemId: "sardine", quantity: 2 },
			{ itemId: "gone_fish", quantity: 9 },
			{ itemId: "tuna", quantity: 0 },
		];
		expect(heldStacks(bag)).toEqual([{ itemId: "sardine", quantity: 2 }]);
		expect(bagValue(bag, 100)).toBe(120);
		expect(bagValue(bag, 50)).toBe(60);
		expect(bagValue([{ itemId: "old_boot", quantity: 1 }], 25)).toBe(1);
	});

	it("puts a Sell beside each kind and keeps the page and owner in every button", () => {
		const bag = Array.from({ length: 7 }, (_unused, index) => ({ itemId: CATCHES[index]!.id, quantity: 1 }));
		const screen = bagScreen(bag, 100, OWNER, 1, "Sold.", 3);
		const ids = customIdsOf(screen);

		expect(ids.filter((id) => id.startsWith("gather:sell:"))).toHaveLength(2);
		expect(ids.every((id) => id.endsWith(`:${OWNER}`))).toBe(true);
		expect(textOf(screen)).toContain("Page 2 of 2");
		expect(textOf(screen)).toContain("3 bait");
	});

	it("disables Sell all on an empty bag", () => {
		const sellAll = buttonsOf(bagScreen([], 100, OWNER)).find((control) =>
			String(control.custom_id).includes("sellall"),
		);
		expect(sellAll?.disabled).toBe(true);
	});
});

describe("scouting", () => {
	/** The choice should be a matter of taste, not a trap: every risk pays about the same on average. */
	it("pays about 60 coins a trip whichever place is chosen", () => {
		for (const risk of ["safe", "steady", "wild"] as const) {
			expect(scoutExpectedCoins(risk)).toBeGreaterThanOrEqual(54);
			expect(scoutExpectedCoins(risk)).toBeLessThanOrEqual(62);
		}
	});

	it("offers one place of each risk", () => {
		let seed = 0.37;
		const roll = (): number => {
			seed = (seed * 9301 + 0.49297) % 1;
			return seed;
		};
		const offer = scoutOffer(roll);

		expect(new Set(offer.map((place) => place.risk))).toEqual(new Set(["safe", "steady", "wild"]));
		expect(offer.every((place) => SCOUT_PLACES.includes(place))).toBe(true);
	});

	it("can pay nothing somewhere wild, scales with the gather rate, and finds a padlock or bait", () => {
		expect(scoutOutcome("wild", [0, 0.5, 0.99], 100)).toEqual({ coins: 0 });
		expect(scoutOutcome("safe", [0, 1, 0.99], 200).coins).toBe(150);
		expect(scoutOutcome("safe", [0.5, 0.5, 0.01], 100).find).toBe("padlock");
		expect(scoutOutcome("safe", [0.5, 0.5, 0.07], 100).find).toBe("bait");
	});

	it("carries the offer's time in each Go, so a trip pays once", () => {
		const offeredAt = new Date(1_800_000_000_000);
		const ids = customIdsOf(scoutScreen(SCOUT_PLACES.slice(0, 3), offeredAt, OWNER));
		expect(ids).toEqual(SCOUT_PLACES.slice(0, 3).map((place) => `gather:go:${place.id}:1800000000000:${OWNER}`));
	});
});

describe("the inventory's tool buttons", () => {
	it("names the action beside a tool and says how many uses are left", () => {
		const account = {
			wallet: 0,
			inventory: [
				{ itemId: "fishing_rod", name: "Fishing Rod", emoji: "🎣", quantity: 2, uses: 9 },
				{ itemId: "hunting_rifle", name: "Hunting Rifle", emoji: "🏹", quantity: 1 },
			],
		} as unknown as EconomyAccount;
		const screen = inventoryScreen(account, "alice", OWNER);
		const labels = buttonsOf(screen).map((control) => control.label);

		expect(labels).toEqual(expect.arrayContaining(["Cast", "Hunt"]));
		expect(textOf(screen)).toContain("9 uses left");
		expect(textOf(screen)).toContain("40 uses left");
	});
});
