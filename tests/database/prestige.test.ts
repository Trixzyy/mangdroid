import { randomInt } from "node:crypto";
import { setAccount } from "../helpers/economyAccount";
import { describeWithMongo } from "../helpers/mongo";
import { ECONOMY } from "@config/constants";
import { Economy, type EconomyAccount } from "@database/models/economy.schema";
import { getOrCreateAccount, incomeEarners, prestigeAccount } from "@database/repositories/economyRepository";
import { netWorthOf } from "@lib/economy/quests.util";
import { BUSINESSES } from "@lib/economy/shop.util";

const GUILD = "900000000000000003";
const ALICE = "100000000000000003";

/** Emptied, restarted or raised by a prestige. */
const CHANGED = ["wallet", "bank", "house", "businesses", "bag", "quests", "prestige"];

/** The money record's own notes: a prestige writes its line there and touches nothing else in them. */
const BOOKS = ["waiting", "unwritten", "flushing", "owed", "settled", "mark", "shut", "openedFor", "updatedAt"];

const KEPT = [
	..."guildId userId worked gambled begged dailyStreak lastDaily hoursWorked lastWorked commandsRan moderated".split(
		" ",
	),
	..."inventory job jobLevel robberySuccess robberyFailed lastRobbed lastRobbedBy revenges heistSuccess heistFailed".split(
		" ",
	),
	..."lastHeist lastBegged pet incomeHour lastActive economyVersion convertedAt upgradeRefund bait lastFished".split(
		" ",
	),
	..."lastHunted lastScouted scoutOffered scoutPlaces catchLog luckBoost deeds achievements goal lastGoal firstSteps contract lastContract fishSpot boatUntil careers jobChangedAt earlyShift kits repairedOn task postcards".split(
		" ",
	),
	..."cosmetics title style sent received createdAt".split(" "),
];

const AT = new Date(Date.UTC(2026, 11, 8, 12));
const business = (businessId: string, value?: number) => ({
	businessId,
	name: businessId,
	emoji: "🏢",
	level: 1,
	income: 0,
	purchasedAt: AT,
	lastCollected: null,
	...(value === undefined ? {} : { value }),
});

const stored = async (): Promise<EconomyAccount> =>
	(await Economy.findOne({ guildId: GUILD, userId: ALICE }).lean<EconomyAccount>().exec())!;

describeWithMongo("a prestige", () => {
	/** A field added later must be decided on: kept by accident, it could carry wealth through. */
	it("has decided what happens to every field of an account", () => {
		const fields = [...new Set(Object.keys(Economy.schema.paths).map((path) => path.split(".")[0]!))];
		const decided = new Set([...CHANGED, ...BOOKS, ...KEPT, "_id", "__v"]);
		expect(fields.filter((field) => !decided.has(field))).toEqual([]);
	});

	it("gives up money, property, the bag and quest progress, and leaves everything else as it was", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await setAccount(GUILD, ALICE, {
			wallet: 100_000,
			bank: 50_000,
			house: { houseId: "mansion", name: "Mansion", emoji: "🏰", value: 200_000, purchasedAt: AT },
			businesses: [business("coffee_shop", 75_000), business("supermarket")],
			bag: [{ itemId: "carp", quantity: 9 }],
			quests: {
				day: "2026-12-08",
				ids: ["work_2"],
				progress: { work: 1 },
				claimed: ["daily"],
				bonus: true,
				swapped: ["heist"],
			},
			lastWorked: AT,
			earlyShift: AT,
			lastFished: AT,
			dailyStreak: 12,
			worked: 80,
			job: "Doctor",
			jobLevel: 8,
			scoutOffered: AT,
			scoutPlaces: ["cave"],
			bait: 3,
			cosmetics: ["leaf"],
			title: "leaf",
			sent: { day: "2026-12-08", total: 900 },
			catchLog: { carp: { count: 9, best: 3 } },
			deeds: { work: 80 },
		});
		const before = await stored();

		expect(await prestigeAccount(GUILD, ALICE, 0, 500_000, 500)).toBe(true);
		const after = await stored();

		expect(after).toMatchObject({ wallet: 500, bank: ECONOMY.startingBank, house: null, businesses: [], prestige: 1 });
		expect(after.bag).toEqual([]);
		expect(after.quests).toEqual({ ...before.quests, progress: {} });
		const kept = (account: EconomyAccount): unknown[] => KEPT.map((field) => account[field as keyof EconomyAccount]);
		expect(kept(after)).toEqual(kept(before));
	});

	it("goes through once however many times it is pressed at the same moment", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await setAccount(GUILD, ALICE, { wallet: 2_000_000 });

		const pressed = await Promise.all(Array.from({ length: 20 }, () => prestigeAccount(GUILD, ALICE, 0, 500_000, 500)));

		expect(pressed.filter(Boolean)).toHaveLength(1);
		expect(await stored()).toMatchObject({ prestige: 1, wallet: 500 });
	});

	/** What the screen says somebody is worth and what the update accepts must be one number. */
	it("agrees with the worth shown, to the last meso, on records missing any of it", async () => {
		const maybe = <T>(value: T): T | undefined => (randomInt(3) === 0 ? undefined : value);
		const ids = [...BUSINESSES.map(({ id }) => id), "closed_down"];

		for (let round = 0; round < 60; round += 1) {
			const owned = ids.filter(() => randomInt(2) === 0).map((id) => business(id, maybe(randomInt(900_000))));
			const fields = {
				wallet: maybe(randomInt(1, 900_000)),
				bank: maybe(randomInt(900_000)),
				house: maybe({ houseId: "mansion", value: maybe(randomInt(900_000)) }),
				businesses: maybe(owned),
			};
			const present = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
			await Economy.collection.deleteMany({ guildId: GUILD, userId: ALICE });
			await Economy.collection.insertOne({ guildId: GUILD, userId: ALICE, ...present });

			const worth = netWorthOf(present);
			expect(await prestigeAccount(GUILD, ALICE, 0, worth + 1, 500)).toBe(false);
			expect(await prestigeAccount(GUILD, ALICE, 0, worth, 500)).toBe(true);
			expect((await stored()).quests).toBeUndefined();
		}
	});

	/** The hourly pass reads only the fields it names, so a missing one would drop the bonus without a word. */
	it("is read with everybody the hourly income pays", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await setAccount(GUILD, ALICE, { businesses: [business("coffee_shop")], prestige: 3, lastActive: AT });

		const read: (number | undefined)[] = [];
		for await (const earner of incomeEarners(1, new Date(AT.getTime() - 1))) {
			if (earner.userId === ALICE) read.push(earner.prestige);
		}
		expect(read).toEqual([3]);
	});
});
