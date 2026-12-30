import { setAccount } from "../../helpers/economyAccount";
import { describeWithMongo } from "../../helpers/mongo";
import { DAY_MS, FACILITIES, HOUR_MS, MINUTE_MS } from "@config/constants";
import { type Business, type EconomyAccount } from "@database/models/economy.schema";
import {
	addBusiness,
	claimEarlyShift,
	findAccount,
	getOrCreateAccount,
	improveBusiness,
	removeBusiness,
} from "@database/repositories/economyRepository";
import {
	coffeeBreakAt,
	facilitiesPaid,
	facilityLevel,
	itemPrice,
	nextFacility,
	petFoodPrice,
	swapsLeft,
} from "@lib/economy/facilities.util";
import { feedPet } from "@lib/economy/petActions.util";
import { swapToday } from "@lib/economy/questActions.util";
import { netWorthOf, pickQuests, prestigeCost, QUEST_POOL, replacementFor } from "@lib/economy/quests.util";
import { questScreen } from "@lib/economy/questScreen.util";
import { SHOP_ITEMS } from "@lib/economy/shop.util";
import { entriesFor, findEntry } from "@lib/economy/shopEntries.util";
import { balancesOf, sellConfirmScreen, shopScreen } from "@lib/economy/shopScreen.util";

const GUILD = "900000000000000004";
const ALICE = "100000000000000004";
const NOW = Date.UTC(2026, 11, 8, 12);
const TODAY = "2026-12-08";

const owned = (businessId: string, facility?: number): Business => ({
	businessId,
	name: businessId,
	emoji: "🏢",
	level: 1,
	income: 100,
	value: 50_000,
	purchasedAt: new Date(NOW),
	lastCollected: null,
	...(facility === undefined ? {} : { facility }),
});

const account = (fields: Partial<EconomyAccount> = {}): EconomyAccount =>
	({
		guildId: GUILD,
		userId: ALICE,
		wallet: 1_000_000,
		bank: 0,
		job: "Unemployed",
		jobLevel: 0,
		worked: 0,
		inventory: [],
		businesses: [],
		house: null,
		pet: null,
		title: null,
		style: null,
		...fields,
	}) as unknown as EconomyAccount;

const shown = (screen: unknown): string => JSON.stringify(screen);

describe("an improvement", () => {
	it("starts at nothing for a business from before there were any, whatever its old level says", () => {
		const old: Business = { ...owned("coffee_shop"), level: 9 };
		expect(facilityLevel([old], "coffee_shop")).toBe(0);
		expect(facilityLevel(undefined, "coffee_shop")).toBe(0);
		expect(facilityLevel([owned("coffee_shop", 7)], "coffee_shop")).toBe(2);
	});

	it("has two levels and then no more, and none for the other businesses", () => {
		expect(nextFacility("coffee_shop", 0)?.price).toBe(15_000);
		expect(nextFacility("coffee_shop", 1)?.price).toBe(30_000);
		expect(nextFacility("coffee_shop", 2)).toBeUndefined();
		expect(nextFacility("lemonade_stand", 0)).toBeUndefined();
	});

	it("adds nothing to what somebody is worth, or to a sale", () => {
		const plain = account({ businesses: [owned("tech_company")] });
		const improved = account({ businesses: [owned("tech_company", 2)] });
		expect(netWorthOf(improved)).toBe(netWorthOf(plain));
		const refund = (from: EconomyAccount): number | undefined =>
			findEntry({ section: "businesses" }, balancesOf(from), "tech_company")?.refund;
		expect(refund(improved)).toBe(refund(plain));
	});

	it("says what it cost before a sale and before a prestige take it", () => {
		const improved = account({
			wallet: prestigeCost(0),
			businesses: [owned("supermarket", 2), owned("restaurant", 1), owned("tech_company")],
		});
		expect(facilitiesPaid(improved.businesses)).toBe(55_000);

		const balances = balancesOf(improved);
		const sale = (id: string): string =>
			shown(
				sellConfirmScreen(findEntry({ section: "businesses" }, balances, id)!, balances, ALICE, {
					section: "businesses",
				}),
			);
		expect(sale("supermarket")).toContain("45,000");
		expect(sale("tech_company")).not.toContain("This is lost");
		const prestige = questScreen(
			{ account: improved, tab: "prestige", questRate: 100, now: NOW, confirming: true },
			ALICE,
		);
		expect(shown(prestige)).toContain("55,000");
	});

	it("is offered on the page of a business that is theirs, until there is nothing left", () => {
		const page = (facility?: number): string =>
			shown(
				shopScreen(
					{ section: "businesses", selectedId: "tech_company" },
					balancesOf(account({ businesses: [owned("tech_company", facility)] })),
					ALICE,
				),
			);
		expect(page()).toContain("Improve for 50,000 mesos");
		expect(page()).toContain("saves less than it costs");
		expect(page(1)).toContain("Improve for 100,000 mesos");
		expect(page(2)).not.toContain("Improve for");
		const unowned = shown(
			shopScreen({ section: "businesses", selectedId: "tech_company" }, balancesOf(account()), ALICE),
		);
		expect(unowned).not.toContain("Improve for");
	});
});

describe("a Coffee break", () => {
	const ready = NOW + 3 * HOUR_MS;
	const cafe = (level: number, earlyShift: Date | null = null) => ({
		businesses: [owned("coffee_shop", level)],
		earlyShift,
	});

	it("lets a shift start 30 and then 60 minutes early", () => {
		expect(coffeeBreakAt(cafe(1), ready)).toBe(ready - 30 * MINUTE_MS);
		expect(coffeeBreakAt(cafe(2), ready)).toBe(ready - 60 * MINUTE_MS);
		expect(coffeeBreakAt(cafe(0), ready)).toBeNull();
		expect(coffeeBreakAt({ businesses: [] }, ready)).toBeNull();
	});

	it("comes back 24 hours after it was used, wherever midnight falls", () => {
		expect(coffeeBreakAt(cafe(2, new Date(ready - DAY_MS)), ready)).toBeNull();
		expect(coffeeBreakAt(cafe(2, new Date(ready - DAY_MS - 10 * MINUTE_MS)), ready)).toBe(ready - 10 * MINUTE_MS);
	});
});

describe("the other improvements", () => {
	it("takes 10% and then 20% off the Items, and off nothing else", () => {
		const price = (section: "items" | "houses" | "pets" | "titles", level?: number): number[] =>
			entriesFor({ section }, balancesOf(account({ businesses: [owned("supermarket", level)] }))).map(
				(entry) => entry.price,
			);
		expect(price("items")).toEqual(SHOP_ITEMS.map((item) => item.price));
		expect(price("items", 1)).toEqual(SHOP_ITEMS.map((item) => Math.ceil(item.price * 0.9)));
		expect(price("items", 2)).toEqual(SHOP_ITEMS.map((item) => itemPrice(item.price, 2)));
		for (const section of ["houses", "pets", "titles"] as const) expect(price(section, 2)).toEqual(price(section));
	});

	it("feeds a pet for half, then for nothing", () => {
		expect([0, 1, 2].map((level) => petFoodPrice(75, level))).toEqual([75, 38, 0]);
	});

	it("never offers a quest had that day, of a kind on the list or begun, or one they cannot do", () => {
		for (let seed = 0; seed < 300; seed += 1) {
			const ids = pickQuests(String(seed), { inventory: [], pet: null });
			const quests = { day: TODAY, ids, progress: { scout: 1 }, claimed: [], bonus: false, swapped: ["daily"] };
			const into = replacementFor(String(seed), { inventory: [], pet: null, quests }, ids[0]!);
			if (into === undefined) continue;
			expect([...ids, "daily"]).not.toContain(into.id);
			expect(into.deed).not.toBe("scout");
			expect(into.needs).toBeUndefined();
			const others = ids.slice(1).map((id) => QUEST_POOL.find((quest) => quest.id === id)?.deed);
			expect(others).not.toContain(into.deed);
		}
	});

	it("counts the swaps used today, and forgets yesterday's", () => {
		const day = (when: string, swapped: string[]) => ({
			businesses: [owned("tech_company", 2)],
			quests: { day: when, ids: [], progress: {}, claimed: [], bonus: false, swapped },
		});
		expect(swapsLeft(day(TODAY, ["heist"]), TODAY)).toBe(1);
		expect(swapsLeft(day(TODAY, ["heist", "feed"]), TODAY)).toBe(0);
		expect(swapsLeft({ ...day(TODAY, []), businesses: [] }, TODAY)).toBe(0);
	});
});

describeWithMongo("improvements on an account", () => {
	const stored = async (): Promise<EconomyAccount> => (await findAccount(GUILD, ALICE))!;
	const { prices } = FACILITIES.coffee_shop;

	beforeEach(async () => {
		await getOrCreateAccount(GUILD, ALICE);
	});

	it("is paid for once however often it is pressed, and starts at nothing when bought again", async () => {
		await setAccount(GUILD, ALICE, { wallet: 200_000 });
		const { value: _value, ...cafe } = owned("coffee_shop");
		await addBusiness(GUILD, ALICE, cafe, 50_000);
		const presses = await Promise.all(
			Array.from({ length: 8 }, () => improveBusiness(GUILD, ALICE, "coffee_shop", 0, prices[0])),
		);
		expect(presses.filter(Boolean)).toHaveLength(1);
		expect(await improveBusiness(GUILD, ALICE, "coffee_shop", 1, prices[1])).toBe(true);
		const improved = await stored();
		expect(improved.wallet).toBe(105_000);
		expect(improved.businesses[0]).toMatchObject({ facility: 2, value: 50_000 });

		expect(await removeBusiness(GUILD, ALICE, { ...improved.businesses[0]!, facility: 1 }, 30_000)).toBe(false);
		expect(await removeBusiness(GUILD, ALICE, improved.businesses[0]!, 30_000)).toBe(true);
		expect((await stored()).wallet).toBe(135_000);
		await addBusiness(GUILD, ALICE, cafe, 50_000);
		expect((await stored()).businesses[0]?.facility ?? 0).toBe(0);
	});

	it("is not sold to somebody who cannot pay for it or does not own the business", async () => {
		await setAccount(GUILD, ALICE, { wallet: 14_999, businesses: [owned("coffee_shop")] });
		expect(await improveBusiness(GUILD, ALICE, "coffee_shop", 0, prices[0])).toBe(false);
		await setAccount(GUILD, ALICE, { wallet: 100_000 });
		expect(await improveBusiness(GUILD, ALICE, "supermarket", 0, prices[0])).toBe(false);
		expect((await stored()).wallet).toBe(100_000);
	});

	it("lets one early shift through, and the next wait runs from it", async () => {
		const lastWorked = new Date(NOW);
		await setAccount(GUILD, ALICE, { lastWorked, businesses: [owned("coffee_shop", 1)] });
		const read = { lastWorked, earlyShift: null, facility: 1 };
		const at = new Date(NOW + 2 * HOUR_MS);
		const tries = await Promise.all(Array.from({ length: 5 }, () => claimEarlyShift(GUILD, ALICE, read, at)));
		expect(tries.filter(Boolean)).toHaveLength(1);
		expect(await stored()).toMatchObject({ lastWorked: at, earlyShift: at });
	});

	it("feeds a pet for nothing without touching the wallet", async () => {
		const pet = { petId: "cat", name: "Cat", type: "Cat", emoji: "🐈", happiness: 100, hunger: 10 };
		await setAccount(GUILD, ALICE, { wallet: 0, businesses: [owned("restaurant", 2)], pet } as never);
		expect(await feedPet(GUILD, ALICE)).toContain("for free");
		expect(await stored()).toMatchObject({ wallet: 0, pet: { hunger: 100 } });
	});

	it("swaps a quest that is not started, once for each level, and there are always three", async () => {
		const quests = {
			day: TODAY,
			ids: ["work_2", "daily", "scout_2"],
			progress: { work: 1 },
			claimed: [],
			bonus: false,
		};
		await setAccount(GUILD, ALICE, { businesses: [owned("tech_company", 1)], quests });
		await expect(swapToday(GUILD, ALICE, "work_2", NOW)).rejects.toThrow(/already started/);
		const presses = await Promise.allSettled([
			swapToday(GUILD, ALICE, "daily", NOW),
			swapToday(GUILD, ALICE, "scout_2", NOW),
			swapToday(GUILD, ALICE, "daily", NOW),
		]);
		expect(presses.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
		const after = (await stored()).quests!;
		expect(after.ids).toHaveLength(3);
		expect(after.swapped).toHaveLength(1);
		expect(after.ids).not.toContain(after.swapped![0]);

		await setAccount(GUILD, ALICE, { businesses: [] });
		await setAccount(GUILD, ALICE, { businesses: [owned("tech_company", 1)] });
		const left = after.ids.find((id) => id !== "work_2")!;
		await expect(swapToday(GUILD, ALICE, left, NOW)).rejects.toThrow(/no swaps left/);
	});
});
