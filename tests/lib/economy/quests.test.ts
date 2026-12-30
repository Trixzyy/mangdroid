import { QUESTS } from "@config/constants";
import { type EconomyAccount } from "@database/models/economy.schema";
import { targetWorthOf } from "@lib/economy/bounty.util";
import { boosted } from "@lib/economy/petEffects.util";
import {
	ACHIEVEMENTS,
	dueAchievements,
	findQuest,
	justFinished,
	nextQuestDay,
	pickQuests,
	prestigeBadge,
	prestigeCost,
	prestigeShare,
	prestiged,
	netWorthOf,
	QUEST_POOL,
	questDay,
	questStates,
	statOf,
} from "@lib/economy/quests.util";
import { findBusiness } from "@lib/economy/shop.util";

const NOW = Date.UTC(2026, 11, 8, 15, 30);
const DAY = "2026-12-08";
const ROD = { itemId: "fishing_rod", name: "Fishing Rod", emoji: "🎣", quantity: 1, purchasedAt: new Date(NOW) };
const PET = { petId: "dragon" } as EconomyAccount["pet"];

function account(overrides: Partial<EconomyAccount> = {}): EconomyAccount {
	return {
		inventory: [],
		pet: null,
		worked: 0,
		heistSuccess: 0,
		dailyStreak: 0,
		wallet: 0,
		bank: 0,
		house: null,
		...overrides,
	} as EconomyAccount;
}

describe("questDay", () => {
	it("turns over at midnight UTC", () => {
		expect(questDay(NOW)).toBe(DAY);
		expect(nextQuestDay(NOW)).toBe(Date.UTC(2026, 11, 9));
		expect(questDay(nextQuestDay(NOW))).toBe("2026-12-09");
	});
});

describe("pickQuests", () => {
	it("picks the same quests for the same seed, each a different kind of task", () => {
		const held = account({ inventory: [ROD], pet: PET });
		const picked = pickQuests("guild:user:2026-12-08", held);

		expect(picked).toHaveLength(QUESTS.perDay);
		expect(pickQuests("guild:user:2026-12-08", held)).toEqual(picked);
		const deeds = picked.map((id) => findQuest(id)?.deed);
		expect(new Set(deeds).size).toBe(QUESTS.perDay);
	});

	/** A fishing quest for somebody without a rod is a quest nobody can finish. */
	it("only offers what the member can do now", () => {
		const seeds = Array.from({ length: 200 }, (_, index) => `seed-${String(index)}`);
		const offered = new Set(seeds.flatMap((seed) => pickQuests(seed, account())));

		const needy = QUEST_POOL.filter((quest) => quest.needs !== undefined).map((quest) => quest.id);
		expect(needy.filter((id) => offered.has(id))).toEqual([]);
		const withRod = new Set(seeds.flatMap((seed) => pickQuests(seed, account({ inventory: [ROD] }))));
		expect(withRod.has("fish_3") || withRod.has("fish_6")).toBe(true);
	});

	it("varies from day to day", () => {
		const days = new Set(Array.from({ length: 10 }, (_, day) => pickQuests(`g:u:${String(day)}`, account()).join()));
		expect(days.size).toBeGreaterThan(1);
	});
});

describe("questStates and justFinished", () => {
	const quests = {
		day: DAY,
		ids: ["work_2", "scout_2", "daily"],
		progress: { work: 2, scout: 1 },
		claimed: ["daily"],
		bonus: false,
	};

	it("reads progress, capped at the target, and what was claimed", () => {
		const states = questStates({ quests: { ...quests, progress: { work: 5, scout: 1 } } }, DAY);

		expect(states.map(({ quest, progress, done, claimed }) => [quest.id, progress, done, claimed])).toEqual([
			["work_2", 2, true, false],
			["scout_2", 1, false, false],
			["daily", 0, false, true],
		]);
	});

	it("reads yesterday's quests as none", () => {
		expect(questStates({ quests }, "2026-12-09")).toEqual([]);
		expect(questStates({ quests: null }, DAY)).toEqual([]);
	});

	/** A third shift after the quest is done must not announce it again. */
	it("names a quest only on the task that carried it over the line", () => {
		expect(justFinished({ quests }, DAY, "work", 1).map((quest) => quest.id)).toEqual(["work_2"]);
		expect(justFinished({ quests: { ...quests, progress: { work: 3 } } }, DAY, "work", 1)).toEqual([]);
		expect(justFinished({ quests }, DAY, "scout", 1)).toEqual([]);
		expect(justFinished({ quests: { ...quests, progress: { daily: 1 } } }, DAY, "daily", 1)).toEqual([]);
	});
});

describe("achievements", () => {
	it("reads each stat from the field that holds it", () => {
		const held = account({ worked: 7, heistSuccess: 2, dailyStreak: 3, prestige: 1, deeds: { fish: 4 } });

		expect([statOf(held, "worked"), statOf(held, "heistSuccess"), statOf(held, "dailyStreak")]).toEqual([7, 2, 3]);
		expect([statOf(held, "prestige"), statOf(held, "fish"), statOf(held, "hunt")]).toEqual([1, 4, 0]);
	});

	it("lists what has been reached and not yet recorded", () => {
		const held = account({ worked: 50, achievements: [{ id: "first_shift", at: new Date(NOW) }] });

		expect(dueAchievements(held).map((entry) => entry.id)).toEqual(["hard_worker"]);
	});

	it("has unique ids", () => {
		expect(new Set(ACHIEVEMENTS.map((entry) => entry.id)).size).toBe(ACHIEVEMENTS.length);
		expect(new Set(QUEST_POOL.map((quest) => quest.id)).size).toBe(QUEST_POOL.length);
	});
});

describe("prestige", () => {
	it("counts money, the house and every business, an older business at its shop price", () => {
		const owned = [{ businessId: "coffee_shop", value: 1 }, { businessId: "coffee_shop" }, { businessId: "gone" }];
		const worth = { wallet: 10, bank: 20, house: { value: 300 }, businesses: owned } as never;
		expect(netWorthOf(worth)).toBe(331 + findBusiness("coffee_shop")!.price);
		expect(targetWorthOf(worth)).toBe(330);
	});

	it("adds whole percents, so a level never comes out one meso short", () => {
		expect([prestiged(100, 3), prestiged(1300, 3), prestiged(333, 1), prestiged(500, 0)]).toEqual([
			115, 1495, 349, 500,
		]);
	});

	it("costs more each time and stops at the top", () => {
		expect([prestigeCost(0), prestigeCost(1), prestigeCost(9)]).toEqual([500_000, 1_000_000, 5_000_000]);
		expect([prestigeShare(0), prestigeShare(3), prestigeShare(25), prestigeShare(undefined)]).toEqual([
			0, 0.15000000000000002, 0.5, 0,
		]);
		expect([prestigeBadge(0), prestigeBadge(1), prestigeBadge(4)]).toEqual(["", "⭐", "⭐4"]);
	});

	it("counts the wallet, the bank and the house, which is what it gives up", () => {
		const held = account({ wallet: 10, bank: 20, house: { value: 300 } as EconomyAccount["house"] });
		expect(netWorthOf(held)).toBe(330);
	});

	it("adds its share to a boosted amount, with or without a pet", () => {
		expect(boosted(1000, null, 2)).toBe(1100);
		expect(boosted(1000, null, 0)).toBe(1000);
		expect(boosted(1000, { boost: 10 } as never, 2)).toBe(1200);
	});
});
