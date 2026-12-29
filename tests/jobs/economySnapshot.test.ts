import { setAccount } from "../helpers/economyAccount";
import { booksOf, totalOf, wealthIn } from "../helpers/moneyRecord";
import { describeWithMongo } from "../helpers/mongo";
import { stoppingAt } from "../helpers/unreliableDatabase";
import { DAY_MS, ECONOMY, MINUTE_MS } from "@config/constants";
import { Bounty } from "@database/models/bounty.schema";
import { Economy } from "@database/models/economy.schema";
import { MoneyDay, type MoneyDayRecord, type MoneySnapshot } from "@database/models/economyDay.schema";
import { Lottery } from "@database/models/lottery.schema";
import { MangoStashEntry } from "@database/models/mangoStash.schema";
import { addToBounty } from "@database/repositories/bountyRepository";
import { findMoneyDay } from "@database/repositories/economyDayRepository";
import { lockEconomy, unlockEconomy } from "@database/repositories/economyLockRepository";
import { addBusiness, fillSlot, prestigeAccount, removeBusiness } from "@database/repositories/economyRepository";
import { readWealth } from "@database/repositories/economySnapshotRepository";
import { loseStake, openHeist, payCrew } from "@database/repositories/heistRepository";
import { saveLottery } from "@database/repositories/lotteryRepository";
import { addToStash } from "@database/repositories/mangoStashRepository";
import {
	adjustWallet,
	debitWallet,
	deleteAccount,
	getOrCreateAccount,
	sendMoney,
	writeWaitingTotals,
} from "@database/repositories/moneyRepository";
import { takeEconomySnapshots } from "@jobs/economySnapshot.util";
import { writeEconomyTotals } from "@jobs/economyTotals.util";
import { findBusiness } from "@lib/economy/shop.util";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/tuningRepository", () => ({
	getTuning: jest.fn(() => Promise.resolve({ startingWallet: 0 })),
}));

const GUILD = "111111111111111111";
const OTHER = "111111111111111112";
const ALICE = "222222222222222222";
const BOB = "333333333333333333";

const START = Date.UTC(2026, 0, 10, 12);
const dayOf = (at: number): string => new Date(at).toISOString().slice(0, 10);
const NONE = { liquid: 0, held: 0, property: 0 };

const client = createMockClient();
let warned: jest.SpyInstance;

/** The clock only: the database and its timers go on by themselves. */
function at(time: number): void {
	jest.spyOn(Date, "now").mockReturnValue(time);
}

/** Moves on to shortly after the next midnight and closes the day before it. */
async function nextDay(time: number): Promise<number> {
	const later = time + DAY_MS;
	at(later);
	await writeWaitingTotals();
	await takeEconomySnapshots(client, later, 1);
	return later;
}

async function snapshotOf(time: number, guildId = GUILD): Promise<MoneySnapshot> {
	const snapshot = (await findMoneyDay(guildId, dayOf(time)))?.snapshot;
	if (snapshot === undefined) throw new Error("There is no snapshot for that day.");
	return snapshot;
}

/** The rule every reader of the record relies on: yesterday, what was booked since, and what was not, make today. */
async function addsUp(guildId = GUILD): Promise<void> {
	const days = await MoneyDay.find({ guildId }).sort({ day: 1 }).lean<MoneyDayRecord[]>().exec();
	const closed = days.filter((day) => day.snapshot !== undefined);
	for (const [index, { day, snapshot }] of closed.entries()) {
		const before = closed[index - 1];
		if (before?.snapshot === undefined || snapshot === undefined) continue;
		expect(snapshot.since).toBe(before.day);
		const since = days.filter((other) => other.day > before.day && other.day <= day);
		const sums = { liquid: "sources", held: "held", property: "property" } as const;
		for (const [measure, field] of Object.entries(sums) as [keyof typeof sums, "sources" | "held" | "property"][]) {
			const booked = since.reduce((sum, other) => sum + totalOf(other[field] ?? {}), 0);
			expect({
				day,
				measure,
				closing: before.snapshot[measure] + booked + (snapshot.unreconciled?.[measure] ?? 0),
			}).toEqual({ day, measure, closing: snapshot[measure] });
		}
	}
}

const HOUSE = { houseId: "hut", name: "Hut", emoji: "🏠", value: 900, purchasedAt: new Date(START) };
const CAFE = {
	businessId: "coffee_shop",
	name: "Coffee shop",
	emoji: "☕",
	level: 1,
	income: 25,
	purchasedAt: new Date(START),
	lastCollected: null,
};

async function lottery(): Promise<void> {
	await saveLottery(GUILD, {
		isActive: true,
		isFrozen: false,
		entryFee: 100,
		basePrizePool: 50,
		maxWinners: 1,
		frequency: "daily",
		nextDrawTime: new Date(START + 90 * DAY_MS),
		announcementChannelId: "1",
		lastModifiedBy: "1",
	});
}

beforeEach(() => {
	warned = jest.spyOn(client.logger, "warn");
	at(START);
});
afterEach(() => jest.restoreAllMocks());

describeWithMongo("the daily count of a server's money", () => {
	it("starts from what is there, whoever put it there and however old it is", async () => {
		await Economy.collection.insertOne({ guildId: GUILD, userId: ALICE, wallet: 500, bank: 70, economyVersion: 1 });
		await setAccount(GUILD, BOB, { businesses: [CAFE], economyVersion: 1 });
		await Bounty.create({ guildId: GUILD, targetId: BOB, pot: 5000, posters: [{ userId: ALICE, amount: 5000 }] });
		await nextDay(START);

		const first = await snapshotOf(START);
		const cafe = findBusiness("coffee_shop")?.price ?? 0;
		expect(cafe).toBeGreaterThan(0);
		expect(first).toMatchObject({ liquid: 570, held: 5000, property: cafe, since: null });
		expect([first.unreconciled, first.undelivered]).toEqual([null, null]);
		expect(warned).not.toHaveBeenCalled();
	});

	it("adds up from day to day for each kind of wealth while money moves between them", async () => {
		await adjustWallet(GUILD, ALICE, 10_000, "shift");
		let now = await nextDay(START);

		await fillSlot(GUILD, ALICE, "house", HOUSE, 900);
		await addBusiness(GUILD, ALICE, CAFE, 2000);
		await debitWallet(GUILD, ALICE, 1000, "heist-stake");
		await openHeist({ guildId: GUILD, channelId: "1", leaderId: ALICE, stake: 1000, startsAt: new Date(now) });
		now = await nextDay(now);
		expect(await snapshotOf(now - DAY_MS)).toMatchObject({ liquid: 6100, held: 1000, property: 2900 });

		await removeBusiness(GUILD, ALICE, { ...CAFE, value: 2000 }, 1200);
		await loseStake(GUILD, ALICE);
		await sendMoney({
			guildId: GUILD,
			fromId: ALICE,
			toId: BOB,
			amount: 300,
			out: "transfer-sent",
			into: "transfer-received",
		});
		now = await nextDay(now);
		expect(await snapshotOf(now - DAY_MS)).toMatchObject({
			liquid: 7300,
			held: 0,
			property: 900,
			unreconciled: NONE,
			undelivered: 0,
		});

		await prestigeAccount(GUILD, ALICE, 0, 7000, 40);
		const { money, property } = await booksOf(GUILD);
		expect([money.prestige?.amount, property.prestige?.amount]).toEqual([40 + ECONOMY.startingBank - 7000, -900]);
		await deleteAccount(GUILD, BOB);
		now = await nextDay(now);
		expect((await snapshotOf(now - DAY_MS)).unreconciled).toEqual(NONE);
		await addsUp();
		expect(warned).not.toHaveBeenCalled();
	});

	it.each<[string, keyof typeof NONE, number, () => PromiseLike<unknown>]>([
		["a wallet", "liquid", 123, () => Economy.updateOne({ guildId: GUILD, userId: ALICE }, { $inc: { wallet: 123 } })],
		["a bank", "liquid", 40, () => Economy.updateOne({ guildId: GUILD, userId: ALICE }, { $inc: { bank: 40 } })],
		["an account deleted by hand", "liquid", -8100, () => Economy.deleteOne({ guildId: GUILD, userId: ALICE })],
		["a pot", "held", -50, () => Bounty.updateOne({ guildId: GUILD }, { $inc: { pot: -50 } })],
		["a lottery's pool", "held", 9, () => Lottery.updateOne({ guildId: GUILD }, { $inc: { prizePool: 9 } })],
		["the stash", "held", 7, () => MangoStashEntry.updateOne({ guildId: GUILD }, { $inc: { held: 7 } })],
		[
			"a house's worth",
			"property",
			-400,
			() => Economy.updateOne({ guildId: GUILD, userId: BOB }, { $set: { "house.value": 500 } }),
		],
	])("shows %s changed by hand as unreconciled, by exactly that much and once", async (_name, measure, by, edit) => {
		await adjustWallet(GUILD, ALICE, 8100, "shift");
		await getOrCreateAccount(GUILD, BOB);
		await fillSlot(GUILD, BOB, "house", HOUSE);
		await lottery();
		await addToStash(GUILD, 100, "stash-catch");
		await addToBounty(GUILD, BOB, ALICE, 5000);
		await adjustWallet(OTHER, ALICE, 5, "shift");
		let now = await nextDay(START);

		await edit();
		now = await nextDay(now);
		expect((await snapshotOf(now - DAY_MS)).unreconciled).toEqual({ ...NONE, [measure]: by });
		expect((await snapshotOf(now - DAY_MS, OTHER)).unreconciled).toEqual(NONE);
		expect(warned).toHaveBeenCalledTimes(1);

		now = await nextDay(now);
		expect((await snapshotOf(now - DAY_MS)).unreconciled).toEqual(NONE);
		expect(warned).toHaveBeenCalledTimes(1);
		await addsUp();
		await addsUp(OTHER);
	});

	/** The gap that is still open: a stake leaves the wallet before the heist has it, so a stop in between loses it. */
	it("shows a stake a stop lost as undelivered, by its amount, with every balance still matching", async () => {
		await adjustWallet(GUILD, ALICE, 1000, "shift");
		let now = await nextDay(START);

		await debitWallet(GUILD, ALICE, 1000, "heist-stake");
		now = await nextDay(now);
		expect(await snapshotOf(now - DAY_MS)).toMatchObject({ unreconciled: NONE, undelivered: 1000 });
		expect(warned).toHaveBeenCalledTimes(1);

		await adjustWallet(GUILD, ALICE, 1000, "heist-stake-back");
		now = await nextDay(now);
		expect(await snapshotOf(now - DAY_MS)).toMatchObject({ unreconciled: NONE, undelivered: -1000 });
	});

	it("waits a moment for a stake that is only on its way", async () => {
		await adjustWallet(GUILD, ALICE, 1000, "shift");
		const now = await nextDay(START);
		await debitWallet(GUILD, ALICE, 1000, "heist-stake");

		at(now + DAY_MS);
		const counting = takeEconomySnapshots(client, now + DAY_MS, 200);
		await new Promise((resolve) => setTimeout(resolve, 100));
		await openHeist({ guildId: GUILD, channelId: "1", leaderId: ALICE, stake: 1000, startsAt: new Date(START) });
		await counting;
		expect((await snapshotOf(now)).undelivered).toBe(0);
	});

	it("counts a payout that has not arrived as held, once, and names nobody on the day", async () => {
		await adjustWallet(GUILD, ALICE, 1000, "shift");
		await debitWallet(GUILD, ALICE, 1000, "heist-stake");
		await openHeist({ guildId: GUILD, channelId: "1", leaderId: ALICE, stake: 1000, startsAt: new Date(START) });
		let now = await nextDay(START);

		// The payout is written, and the bot stops before anything of it arrives.
		await stoppingAt(2, "before", () => payCrew(GUILD, ALICE, 1000, 400));
		const waiting = await readWealth(GUILD, dayOf(now));
		expect(waiting.closing).toMatchObject({ liquid: ECONOMY.startingBank, held: 1000 });

		// It arrives after midnight, so the day that ended still holds it and only the next one has it paid.
		for (const held of [1000, 0]) {
			now = await nextDay(now);
			expect(await snapshotOf(now - DAY_MS)).toMatchObject({ held, unreconciled: NONE, undelivered: 0 });
		}
		const days = await MoneyDay.find({ guildId: GUILD }).lean().exec();
		expect(days.flatMap(({ sources }) => sources["heist-won"]?.amount ?? [])).toEqual([400]);
		expect(JSON.stringify(days)).not.toContain(ALICE);
		expect(JSON.stringify(days)).not.toMatch(/owed|toId/);
		await addsUp();
	});

	it("covers every day the bot was away for with the next count, and says since when", async () => {
		await adjustWallet(GUILD, ALICE, 100, "shift");
		const now = await nextDay(START);
		await adjustWallet(GUILD, ALICE, 20, "daily");
		await writeWaitingTotals();
		const back = await nextDay(now + 5 * DAY_MS);

		expect(await snapshotOf(back - DAY_MS)).toMatchObject({ since: dayOf(START), liquid: 120, unreconciled: NONE });
		await addsUp();
	});

	it("counts a day once, only when it is over, and leaves what came after midnight to the next", async () => {
		await adjustWallet(GUILD, ALICE, 100, "shift");
		const midnight = Date.UTC(2026, 0, 11);
		at(midnight + MINUTE_MS);
		await takeEconomySnapshots(client, midnight + MINUTE_MS, 1);
		expect((await findMoneyDay(GUILD, "2026-01-10"))?.snapshot).toBeUndefined();

		await adjustWallet(GUILD, ALICE, 7, "daily");
		await Promise.all([1, 2].map(() => takeEconomySnapshots(client, midnight + 6 * MINUTE_MS, 1)));
		expect((await snapshotOf(START)).liquid).toBe(100);

		await adjustWallet(GUILD, ALICE, 1, "beg");
		await takeEconomySnapshots(client, midnight + 600 * MINUTE_MS, 1);
		expect((await snapshotOf(START)).liquid).toBe(100);
	});

	it("adds a total that was still waiting when the day was counted without unsettling the count", async () => {
		await adjustWallet(GUILD, ALICE, 100, "shift");
		const now = await nextDay(START);
		await adjustWallet(GUILD, ALICE, 30, "shift");
		at(now + DAY_MS);
		// Counted before the writer came round, as after a restart.
		await takeEconomySnapshots(client, now + DAY_MS, 1);
		expect((await snapshotOf(now)).liquid).toBe(130);
		await nextDay(now + DAY_MS);
		await addsUp();
		expect(warned).not.toHaveBeenCalled();
	});

	it("leaves a server whose economy is shut until it is open again, and goes on with the others", async () => {
		await adjustWallet(GUILD, ALICE, 100, "shift");
		await adjustWallet(OTHER, ALICE, 5, "shift");
		await lockEconomy(GUILD, "maintenance");
		const now = await nextDay(START);
		expect((await findMoneyDay(GUILD, dayOf(START)))?.snapshot).toBeUndefined();
		expect((await snapshotOf(START, OTHER)).liquid).toBe(5);
		await unlockEconomy(GUILD);
		await takeEconomySnapshots(client, now, 1);
		expect((await snapshotOf(START)).liquid).toBe(100);
	});

	it("finds no difference while members play and the writer writes, however often it counts", async () => {
		const people = Array.from({ length: 8 }, (_, index) => `44444444444444444${String(index)}`);
		for (const id of people) await adjustWallet(GUILD, id, 1000, "shift");
		let busy = true;
		const playing = people.map(async (id, index) => {
			for (let turn = 0; busy; turn += 1) {
				await adjustWallet(GUILD, id, 3, "shift");
				await addToStash(GUILD, 2, "stash-catch");
				await sendMoney({
					guildId: GUILD,
					fromId: id,
					toId: people[(index + 1 + (turn % 5)) % people.length] ?? "",
					amount: 1,
					out: "transfer-sent",
					into: "transfer-received",
				});
				await new Promise((resolve) => setTimeout(resolve, 5));
			}
		});
		try {
			for (let look = 0; look < 12; look += 1) {
				// The count of one bot beside the last pass of another, which it has to notice and wait out.
				const [{ base }] = await Promise.all([readWealth(GUILD, dayOf(START)), writeWaitingTotals()]);
				expect(base).toMatchObject(NONE);
			}
		} finally {
			busy = false;
			await Promise.all(playing);
		}
		const { closing } = await readWealth(GUILD, dayOf(START));
		expect(closing).toEqual(await wealthIn(GUILD));
	}, 60_000);

	it("counts a total once wherever the bot stopped while moving it to its day", async () => {
		for (const when of ["before", "after"] as const) {
			for (let stop = 1; ; stop += 1) {
				await adjustWallet(GUILD, ALICE, 10, "shift");
				const got = await stoppingAt(stop, when, writeWaitingTotals);
				expect({ when, stop, ...(await readWealth(GUILD, dayOf(START))).base }).toMatchObject({ when, stop, ...NONE });
				await writeWaitingTotals();
				if (!got) break;
			}
		}
	});

	it("starts over when totals moved between reading the days and reading the accounts", async () => {
		await adjustWallet(GUILD, ALICE, 10, "shift");
		const accounts = Economy.aggregate.bind(Economy);
		const reading = jest.spyOn(Economy, "aggregate").mockImplementationOnce((stages) => {
			const query = accounts(stages);
			const rows = query.cursor.bind(query);
			query.cursor = (() =>
				(async function* () {
					await writeWaitingTotals();
					yield* rows();
				})()) as never;
			return query;
		});
		expect((await readWealth(GUILD, dayOf(START))).base).toMatchObject(NONE);
		expect(reading).toHaveBeenCalledTimes(2);
	});

	it("is looked for by the writer's own job, soon after a start and then every few minutes", async () => {
		await adjustWallet(GUILD, ALICE, 100, "shift");
		at(START + DAY_MS);
		await writeEconomyTotals(client, START + DAY_MS);
		expect((await snapshotOf(START)).liquid).toBe(100);

		await adjustWallet(OTHER, ALICE, 5, "shift");
		await writeEconomyTotals(client, START + DAY_MS + MINUTE_MS);
		expect((await findMoneyDay(OTHER, dayOf(START)))?.snapshot).toBeUndefined();
		await writeEconomyTotals(client, START + DAY_MS + 11 * MINUTE_MS);
		expect(await snapshotOf(START, OTHER)).toMatchObject({ liquid: 0, since: null });
	});

	it("keeps no name, ID or time in the record", async () => {
		await adjustWallet(GUILD, ALICE, 100, "shift");
		await nextDay(START);
		const kept = JSON.stringify(await MoneyDay.find().lean().exec());
		expect(kept).not.toContain(ALICE);
		expect(kept).not.toMatch(/T\d\d:\d\d/);
	});
});
