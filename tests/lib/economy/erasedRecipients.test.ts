import mongoose from "mongoose";
import { booksOf, gapsIn, leftovers, NO_GAPS } from "../../helpers/moneyRecord";
import { describeWithMongo } from "../../helpers/mongo";
import { addToStash } from "../../helpers/stash";
import { holdBack } from "../../helpers/unreliableDatabase";
import { DAY_MS, SECOND_MS } from "@config/constants";
import { type LotteryDraw, type LotteryRecord } from "@database/models/lottery.schema";
import { eraseUserData } from "@database/repositories/accountRepository";
import {
	addLoot,
	addToBounty,
	claimRaid,
	dropBountiesOn,
	joinRaid,
	openRaid,
	payDefender,
	payRaider,
	payRaidPoster,
} from "@database/repositories/bountyRepository";
import { findMoneyDay, OWED_LIMIT } from "@database/repositories/economyDayRepository";
import { lockEconomy, unlockEconomy } from "@database/repositories/economyLockRepository";
import { addGear, openHeist, payCrew, settleGear } from "@database/repositories/heistRepository";
import {
	addEntry,
	claimDueDraw,
	deleteLottery,
	getLottery,
	recordDraw,
	saveLottery,
} from "@database/repositories/lotteryRepository";
import { getStash, payFromStash } from "@database/repositories/mangoStashRepository";
import {
	adjustWallet,
	debitWallet,
	deleteAccount,
	findAccount,
	writeWaitingTotals,
} from "@database/repositories/moneyRepository";
import { refundRetiredCasino } from "@database/repositories/retiredCasinoRepository";
import { takeEconomySnapshots } from "@jobs/economySnapshot.util";
import { settleRaid } from "@lib/economy/bountyActions.util";
import { DELETED_USER_ID, DELETED_USER_NAME } from "@testify/shared";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/tuningRepository", () => ({
	...jest.requireActual<object>("@database/repositories/tuningRepository"),
	getTuning: jest.fn(() => Promise.resolve({ startingWallet: 500 })),
}));

const GUILD = "900000000000000001";
const [ALICE, BOB, CAROL] = ["100000000000000001", "100000000000000002", "100000000000000003"] as const;

const raw = (name: string): mongoose.Collection => mongoose.connection.collection(name);
const fund = (id: string, amount: number) => adjustWallet(GUILD, id, amount, "staff-added");
/** What somebody has beyond what a new account starts with. */
const paidTo = async (id: string): Promise<number> => ((await findAccount(GUILD, id))?.wallet ?? 0) - 500;

async function ticket(userId: string, tickets = 1): Promise<void> {
	await fund(userId, 100 * tickets);
	await debitWallet(GUILD, userId, 100 * tickets, "lottery-ticket");
	await addEntry(GUILD, { userId, userTag: "somebody", tickets }, 100 * tickets);
}

/** A due lottery that was claimed with these people in it, one ticket each unless it says otherwise. */
async function claimed(entrants: readonly string[], base = 0): Promise<LotteryRecord> {
	await saveLottery(GUILD, {
		entryFee: 100,
		basePrizePool: base,
		maxWinners: 10,
		nextDrawTime: new Date(Date.now() - SECOND_MS),
		announcementChannelId: "1",
		lastModifiedBy: "1",
	});
	for (const userId of entrants) await ticket(userId);
	const drawn = await claimDueDraw();
	if (drawn === null) throw new Error("the draw was not claimed");
	return drawn;
}

/** Everybody who was in it wins the same. */
function wonBy(drawn: LotteryRecord): LotteryDraw {
	const prizeAmount = Math.floor(drawn.prizePool / drawn.entries.length);
	return {
		drawTime: new Date(),
		totalPrizePool: drawn.prizePool,
		totalTickets: drawn.entries.length,
		winners: drawn.entries.map(({ userId, userTag }) => ({ userId, userTag, prizeAmount })),
	};
}

async function recovered(): Promise<void> {
	for (let pass = 0; pass < 2; pass += 1) {
		await Promise.all([writeWaitingTotals(), writeWaitingTotals(), writeWaitingTotals()]);
	}
	expect((await writeWaitingTotals()).failed).toEqual([]);
}

/** Every collection there is, so a record nobody thought of is looked at too. */
async function placesNaming(userId: string): Promise<string[]> {
	const names = (await mongoose.connection.db?.listCollections().toArray()) ?? [];
	const found: string[] = [];
	for (const { name } of names) {
		if (JSON.stringify(await raw(name).find({}).toArray()).includes(userId)) found.push(name);
	}
	return found;
}

afterEach(async () => {
	jest.restoreAllMocks();
	if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) return;
	for (const { name } of (await mongoose.connection.db?.listCollections().toArray()) ?? [])
		await raw(name).deleteMany({});
});

describeWithMongo("a lottery draw recorded after a winner's data was deleted", () => {
	it("pays everybody else once, and neither pays, names nor remembers the one who is gone", async () => {
		const drawn = await claimed([ALICE, BOB, CAROL], 30);
		const draw = wonBy(drawn);
		expect(draw.winners).toHaveLength(3);

		await eraseUserData(ALICE);
		expect(await placesNaming(ALICE)).toEqual([]);

		await recordDraw(drawn, draw);
		expect(await placesNaming(ALICE)).toEqual([]);
		await recovered();
		await recordDraw(drawn, draw);
		await recovered();

		expect(await placesNaming(ALICE)).toEqual([]);
		expect(await findAccount(GUILD, ALICE)).toBeNull();
		expect([await paidTo(BOB), await paidTo(CAROL)]).toEqual([110, 110]);

		const { money, held } = await booksOf(GUILD);
		expect(money["lottery-prize"]).toEqual({ amount: 220, count: 2 });
		expect(held["held-closed"]).toEqual({ amount: -110, count: 1 });
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
		expect(await getLottery(GUILD)).toMatchObject({ prizePool: 30, entries: [] });
		expect((await getLottery(GUILD))?.history).toHaveLength(1);
		expect((await getLottery(GUILD))?.history[0]?.winners[0]).toEqual({
			userId: DELETED_USER_ID,
			userTag: DELETED_USER_NAME,
			prizeAmount: 110,
		});
	});
});

describeWithMongo("a lottery draw made from an old copy", () => {
	it("ends the whole prize when everybody who won is gone, and starts the next round as usual", async () => {
		const drawn = await claimed([ALICE], 30);
		await eraseUserData(ALICE);
		expect(await recordDraw(drawn, wonBy(drawn))).toEqual([
			{ userId: DELETED_USER_ID, userTag: DELETED_USER_NAME, prizeAmount: 130 },
		]);
		await recovered();
		expect(await placesNaming(ALICE)).toEqual([]);
		expect((await booksOf(GUILD)).held["held-closed"]).toEqual({ amount: -130, count: 1 });
		expect((await getLottery(GUILD))?.prizePool).toBe(30);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
		expect(await leftovers()).toBe(0);
	});

	it("leaves the new ticket of somebody who came back since for the next draw, and pays nothing for the old", async () => {
		await claimed([]);
		await ticket(ALICE, 3);
		await ticket(BOB);
		await raw("lotteries").updateOne({}, { $set: { nextDrawTime: new Date(0) } });
		const drawn = await claimDueDraw();
		if (drawn === null) throw new Error("the draw was not claimed");
		await eraseUserData(ALICE);
		await ticket(ALICE);

		await recordDraw(drawn, wonBy(drawn));
		await recovered();
		expect([await paidTo(ALICE), await paidTo(BOB)]).toEqual([0, 200]);
		const after = await getLottery(GUILD);
		expect(after?.entries).toMatchObject([{ userId: ALICE, tickets: 1 }]);
		expect(after?.prizePool).toBe(100);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("records nothing once the same lottery was claimed again, or deleted and set up anew", async () => {
		const first = await claimed([ALICE, BOB]);
		await raw("lotteries").updateOne({}, { $set: { nextDrawTime: new Date(0) } });
		const second = await claimDueDraw();
		if (second === null) throw new Error("the draw was not claimed");
		expect(await recordDraw(first, wonBy(first))).toBeNull();
		// A prize that cannot arrive yet keeps the record there, for the new lottery to take over.
		await raw("economies").updateOne({ userId: ALICE }, { $set: { wallet: "broken" } });
		expect(await recordDraw(second, wonBy(second))).toHaveLength(2);

		const third = await claimed([BOB]);
		await deleteLottery(GUILD);
		const fresh = { nextDrawTime: new Date(), announcementChannelId: "1", lastModifiedBy: "1" };
		await saveLottery(GUILD, { ...fresh, entryFee: 100, basePrizePool: 40 });
		expect(await recordDraw(third, wonBy(third))).toBeNull();
		expect(await getLottery(GUILD)).toMatchObject({ prizePool: 40, history: [] });
	});

	it("is forgotten when it is recorded while its winner's data is being deleted", async () => {
		const drawn = await claimed([ALICE, BOB]);
		const erasing = holdBack("lotteries", ([, update]) => JSON.stringify(update).includes('"$pull":{"entries"'));
		const erased = eraseUserData(ALICE);
		await erasing.reached;
		expect(await recordDraw(drawn, wonBy(drawn))).toMatchObject([{ userId: ALICE }, { userId: BOB }]);
		erasing.release();
		await erased;
		erasing.restore();
		await recovered();
		expect(await placesNaming(ALICE)).toEqual([]);
		expect(await paidTo(BOB)).toBe(100);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("closes the day with sums that add up and name nobody", async () => {
		const noon = Date.UTC(2026, 0, 10, 12);
		const clock = jest.spyOn(Date, "now").mockReturnValue(noon);
		const nextDay = async (time: number): Promise<void> => {
			clock.mockReturnValue(time);
			await writeWaitingTotals();
			await takeEconomySnapshots(createMockClient(), time, 1);
		};
		const drawn = await claimed([ALICE, BOB]);
		await nextDay(noon + DAY_MS);
		await eraseUserData(ALICE);
		await recordDraw(drawn, wonBy(drawn));
		await nextDay(noon + 2 * DAY_MS);

		const day = await findMoneyDay(GUILD, "2026-01-11");
		expect(day?.snapshot).toMatchObject({ unreconciled: { liquid: 0, held: 0, property: 0 }, undelivered: 0, held: 0 });
		const records = JSON.stringify([
			await raw("economymoneydays").find({}).toArray(),
			await raw("economyactivitydays").find({}).toArray(),
		]);
		for (const id of [ALICE, BOB]) expect(records).not.toContain(id);
	});
});

describeWithMongo("a table of the removed casino refunded after a player's data was deleted", () => {
	it("refunds the others from what is on the table now, not from what was read", async () => {
		const seat = (amount: number): object => ({ bets: [{ amount }] });
		await raw("rouletterounds").insertOne({
			guildId: GUILD,
			status: "betting",
			players: { [ALICE]: seat(90), [BOB]: seat(40) },
		});
		const asleep = holdBack("rouletterounds", ([, update]) => JSON.stringify(update).includes("settled"));
		const slow = refundRetiredCasino();
		await asleep.reached;
		await eraseUserData(ALICE);
		asleep.release();
		const refunds = await slow;
		asleep.restore();
		await recovered();
		await refundRetiredCasino();
		await recovered();

		expect(await placesNaming(ALICE)).toEqual([]);
		expect(await paidTo(BOB)).toBe(40);
		expect(refunds).toEqual({ hands: 0, rounds: 1, coins: 40 });
		expect((await booksOf(GUILD)).money["casino-refund"]).toEqual({ amount: 40, count: 1 });
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});
});

describeWithMongo("a raid claimed after a poster's data was deleted", () => {
	it("does not bring the poster back, and leaves their share in the pot as deleting always does", async () => {
		for (const [poster, amount] of [
			[ALICE, 5000],
			[BOB, 3000],
		] as const) {
			await fund(poster, amount);
			await debitWallet(GUILD, poster, amount, "bounty-posted");
			await addToBounty(GUILD, CAROL, poster, amount);
		}
		const RAIDER = "100000000000000004";
		await fund(CAROL, 10);
		await fund(RAIDER, 700);
		await debitWallet(GUILD, RAIDER, 700, "raid-stake");
		const start = { channelId: "1", leaderId: RAIDER, stake: 700, startsAt: new Date() };
		await openRaid(GUILD, CAROL, start, new Date());

		const asleep = holdBack("bounties", ([, update]) => JSON.stringify(update).includes("settling"));
		const slow = claimRaid(GUILD, CAROL, "lost", 0.5, new Date());
		await asleep.reached;
		await eraseUserData(ALICE);
		asleep.release();
		const record = await slow;
		asleep.restore();
		if (record === null) throw new Error("the raid was not claimed");
		expect(await placesNaming(ALICE)).toEqual([]);
		await settleRaid(record);
		await recovered();

		expect(await placesNaming(ALICE)).toEqual([]);
		expect(await paidTo(BOB)).toBe(2700);
		expect((await booksOf(GUILD)).held["pot-left"]).toEqual({ amount: -5000, count: 1 });
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
		expect(await leftovers()).toBe(0);
	});
});

describeWithMongo("a bounty's posters while one of them has their data deleted", () => {
	it("are not copied past the deletion by a raid that moves them", async () => {
		await fund(ALICE, 5000);
		await debitWallet(GUILD, ALICE, 5000, "bounty-posted");
		await addToBounty(GUILD, CAROL, ALICE, 5000);
		await fund(BOB, 700);
		await debitWallet(GUILD, BOB, 700, "raid-stake");
		await openRaid(GUILD, CAROL, { channelId: "1", leaderId: BOB, stake: 700, startsAt: new Date() }, new Date());

		const erasing = holdBack("bounties", ([where]) => JSON.stringify(where).includes("posters.userId"));
		const erased = eraseUserData(ALICE);
		await erasing.reached;
		await claimRaid(GUILD, CAROL, "calledOff", null, null);
		erasing.release();
		await erased;
		erasing.restore();
		expect(await placesNaming(ALICE)).toEqual([]);
	});
});

describeWithMongo("a bounty handed back while a raid on its target settles", () => {
	const RAIDER = "100000000000000004";
	const DAVE = "100000000000000005";

	/** The payment of one poster out of this list, held back once it is asked for. */
	const holdRefund = (list: "posters" | "raid.posters", userId: string) =>
		holdBack("bounties", ([, update]) => JSON.stringify(update).includes(`"$pull":{"${list}":{"userId":"${userId}"`));

	/** Bob's and Dave's bounty on Alice, whose data is being deleted; refunding Bob is held back while the raid is claimed. */
	async function claimedWhileRefunding(outcome: "lost" | "won" | "calledOff") {
		for (const [poster, amount] of [
			[BOB, 5000],
			[DAVE, 3000],
		] as const) {
			await fund(poster, amount);
			await debitWallet(GUILD, poster, amount, "bounty-posted");
			await addToBounty(GUILD, ALICE, poster, amount);
		}
		await fund(RAIDER, 700);
		await debitWallet(GUILD, RAIDER, 700, "raid-stake");
		await openRaid(GUILD, ALICE, { channelId: "1", leaderId: RAIDER, stake: 700, startsAt: new Date() }, new Date());

		const asleep = holdRefund("posters", BOB);
		const erased = eraseUserData(ALICE);
		await asleep.reached;
		const record = await claimRaid(GUILD, ALICE, outcome, 0.5, new Date());
		if (record === null) throw new Error("the raid was not claimed");
		expect(record.raid?.posters).toHaveLength(2);
		return {
			record,
			release: asleep.release,
			finish: async () => {
				await erased;
				asleep.restore();
				await recovered();
			},
		};
	}

	const paid = async (): Promise<number[]> => {
		const all: number[] = [];
		for (const id of [BOB, DAVE, RAIDER]) all.push((await findAccount(GUILD, id)) === null ? 0 : await paidTo(id));
		return all;
	};

	async function nothingLeft(): Promise<void> {
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
		expect(await placesNaming(ALICE)).toEqual([]);
		expect(await raw("bounties").countDocuments({})).toBe(0);
		expect(await leftovers()).toBe(0);
	}

	async function everybodyRefundedOnce(): Promise<void> {
		expect(await paid()).toEqual([5000, 3000, 700]);
		const { money, held } = await booksOf(GUILD);
		expect(money["bounty-back"]).toEqual({ amount: 8000, count: 2 });
		expect(money["raid-stake-back"]).toEqual({ amount: 700, count: 1 });
		for (const source of ["held-closed", "pot-left", "bounty-fee"] as const) expect(held[source]).toBeUndefined();
		await nothingLeft();
	}

	it.each(["lost", "won", "calledOff"] as const)("still pays every poster once: %s", async (outcome) => {
		const { record, release, finish } = await claimedWhileRefunding(outcome);
		release();
		await finish();
		await everybodyRefundedOnce();

		// Everything once more, the settling that the raid was claimed for included.
		await settleRaid(record, () => 0.5);
		await dropBountiesOn(ALICE);
		await eraseUserData(ALICE);
		await recovered();
		await everybodyRefundedOnce();
	});

	it("does not share out a pot that is being handed back", async () => {
		const { record, release, finish } = await claimedWhileRefunding("won");
		const second = holdRefund("raid.posters", DAVE);
		release();
		await second.reached;
		expect((await settleRaid(record, () => 0.5)).outcome).toBe("calledOff");
		second.release();
		second.restore();
		await finish();
		await everybodyRefundedOnce();
	});

	it.each(["before", "after"] as const)(
		"belongs to the refund from the first raider on, when the raid was won %s that",
		async (won) => {
			const EVE = "100000000000000006";
			for (const [poster, amount] of [
				[BOB, 5000],
				[DAVE, 3000],
			] as const) {
				await fund(poster, amount);
				await debitWallet(GUILD, poster, amount, "bounty-posted");
				await addToBounty(GUILD, ALICE, poster, amount);
			}
			for (const raider of [RAIDER, EVE]) {
				await fund(raider, 700);
				await debitWallet(GUILD, raider, 700, "raid-stake");
			}
			await openRaid(GUILD, ALICE, { channelId: "1", leaderId: RAIDER, stake: 700, startsAt: new Date() }, new Date());
			await joinRaid(GUILD, ALICE, EVE, 700, 5);
			const claim = () => claimRaid(GUILD, ALICE, "won", 0.5, new Date());
			const early = won === "before" ? await claim() : null;

			// The first raider is off the bounty and owed their stake, which has not reached them.
			const credit = holdBack("economies", ([, update]) => JSON.stringify(update).includes('"$push":{"settled"'));
			const erased = eraseUserData(ALICE);
			await credit.reached;
			const [bounty] = await raw("bounties").find({}).toArray();
			expect(bounty).toMatchObject({
				raid: { crew: [{ userId: EVE }], outcome: "calledOff" },
				owed: [{ toId: RAIDER, amount: 700 }],
			});

			const record = early ?? (await claim());
			if (record === null) throw new Error("the raid was not claimed");
			expect(await addLoot(GUILD, ALICE, 0, 4000)).toBe(false);
			if (won === "before") expect((await settleRaid(record, () => 0.5)).outcome).toBe("calledOff");
			credit.release();
			await erased;
			credit.restore();
			await recovered();

			const check = async (): Promise<void> => {
				expect([...(await paid()), await paidTo(EVE)]).toEqual([5000, 3000, 700, 700]);
				const { money, held } = await booksOf(GUILD);
				expect(money["bounty-back"]).toEqual({ amount: 8000, count: 2 });
				expect(money["raid-stake-back"]).toEqual({ amount: 1400, count: 2 });
				expect(money["raid-won"]).toBeUndefined();
				for (const source of ["held-closed", "pot-left", "bounty-fee"] as const) expect(held[source]).toBeUndefined();
				await nothingLeft();
			};
			await check();
			await settleRaid(record, () => 0.5);
			await dropBountiesOn(ALICE);
			await eraseUserData(ALICE);
			await recovered();
			await check();
		},
	);

	it("shares nothing out when nobody is left in the crew to share with", async () => {
		await raidOn(ALICE, BOB, RAIDER);
		await claimRaid(GUILD, ALICE, "won", 0.5, new Date());
		await eraseUserData(RAIDER);
		expect(await addLoot(GUILD, ALICE, 0, 0)).toBe(false);
		await dropBountiesOn(ALICE);
		await recovered();
		expect(await paidTo(BOB)).toBe(5000);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("pays the crew their share, and no poster, once the pot was shared out", async () => {
		await raidOn(ALICE, BOB, RAIDER);
		const record = await claimRaid(GUILD, ALICE, "won", 0.5, new Date());
		if (record === null) throw new Error("the raid was not claimed");
		const asleep = holdBack("bounties", ([, update]) => JSON.stringify(update).includes('"$pull":{"raid.crew"'));
		const erased = eraseUserData(ALICE);
		await asleep.reached;
		expect(await addLoot(GUILD, ALICE, 0, 5000)).toBe(true);
		asleep.release();
		await erased;
		asleep.restore();
		await settleRaid(record, () => 0.5);
		await recovered();
		expect(await paid()).toEqual([0, 0, 5700]);
		expect((await booksOf(GUILD)).held["held-closed"]).toBeUndefined();
		await nothingLeft();
	});
});

/** Everything else that takes a payout off a record, called with what was read before the receiver was erased. */
const GUARDED: [name: string, prepare: () => Promise<unknown>, stale: () => Promise<unknown>, answer: unknown][] = [
	["a heist's payout", () => heistOf(ALICE), () => payCrew(GUILD, ALICE, 1000, 500), false],
	["what gear held", () => heistOf(ALICE, 250), () => settleGear(GUILD, { userId: ALICE, held: 250 }, 100), false],
	[
		"a raider's stake",
		() => raidOn(CAROL, BOB, ALICE),
		() => payRaider(GUILD, CAROL, { userId: ALICE, stake: 700, joinedAt: new Date() }),
		false,
	],
	[
		"a poster's share of a raid",
		async () => {
			await raidOn(CAROL, ALICE, BOB);
			await claimRaid(GUILD, CAROL, "lost", 0.5, new Date());
		},
		() => payRaidPoster(GUILD, CAROL, { userId: ALICE, amount: 5000 }, 4500),
		false,
	],
	[
		"a stake lost to the target",
		() => raidOn(ALICE, BOB, CAROL),
		() => payDefender(GUILD, ALICE, { userId: CAROL, stake: 700, joinedAt: new Date() }),
		false,
	],
	[
		"a hand of the removed casino",
		() => raw("casinohands").insertOne({ guildId: GUILD, userId: ALICE, staked: 400 }),
		refundRetiredCasino,
		{ hands: 0, rounds: 0, coins: 0 },
	],
];

async function heistOf(leaderId: string, gear = 0): Promise<void> {
	await fund(leaderId, 1000 + gear);
	await debitWallet(GUILD, leaderId, 1000, "heist-stake");
	await openHeist({ guildId: GUILD, channelId: "1", leaderId, stake: 1000, startsAt: new Date() });
	if (gear === 0) return;
	await debitWallet(GUILD, leaderId, gear, "heist-gear");
	await addGear(GUILD, { userId: leaderId, held: gear });
}

async function raidOn(targetId: string, posterId: string, leaderId: string): Promise<void> {
	await fund(posterId, 5000);
	await debitWallet(GUILD, posterId, 5000, "bounty-posted");
	await addToBounty(GUILD, targetId, posterId, 5000);
	await fund(leaderId, 700);
	await debitWallet(GUILD, leaderId, 700, "raid-stake");
	await openRaid(GUILD, targetId, { channelId: "1", leaderId, stake: 700, startsAt: new Date() }, new Date());
}

describeWithMongo("a payout asked for after its receiver's data was deleted", () => {
	it.each(GUARDED)("is refused by the record itself: %s", async (_name, prepare, stale, answer) => {
		await prepare();
		await eraseUserData(ALICE);
		expect(await stale()).toEqual(answer);
		await recovered();
		expect(await placesNaming(ALICE)).toEqual([]);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("ends for a find in the stash, which opens no account for somebody who has none any more", async () => {
		await fund(ALICE, 1);
		await addToStash(GUILD, 10_000, "stash-catch");
		await eraseUserData(ALICE);
		await payFromStash(GUILD, ALICE, { share: 0.25, cap: 25_000, floor: 10_000 });
		await recovered();
		expect(await placesNaming(ALICE)).toEqual([]);
		expect((await booksOf(GUILD)).held["held-closed"]).toEqual({ amount: -2500, count: 1 });
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});
});

describeWithMongo("an account opened for a payout that ended meanwhile", () => {
	it("goes again when a sleeping worker opens it after the deletion", async () => {
		await heistOf(ALICE);
		await deleteAccount(GUILD, ALICE);
		const asleep = holdBack("economies", ([, update]) => JSON.stringify(update).includes("openedFor"));
		const slow = payCrew(GUILD, ALICE, 1000);
		await asleep.reached;
		await eraseUserData(ALICE);
		asleep.release();
		await slow;
		asleep.restore();
		expect(await findAccount(GUILD, ALICE)).toBeNull();
		await recovered();
		expect(await placesNaming(ALICE)).toEqual([]);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it.each([false, true])("goes with the writer when that worker stopped right after, server shut: %s", async (shut) => {
		await fund(ALICE, 0);
		// What the worker leaves: the account, not let in, for a payout nobody owes any more.
		await raw("economies").updateOne({}, { $set: { shut: "opening", openedFor: "ended", unwritten: true } });
		if (shut) {
			await lockEconomy(GUILD, "maintenance");
			await recovered();
			await unlockEconomy(GUILD);
		}
		await recovered();
		expect(await placesNaming(ALICE)).toEqual([]);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("stays when its owner came to use it first", async () => {
		await fund(ALICE, 0);
		await raw("economies").updateOne({}, { $set: { shut: "opening", openedFor: "ended", unwritten: true } });
		await fund(ALICE, 25);
		await recovered();
		expect(await paidTo(ALICE)).toBe(25);
		expect(await leftovers()).toBe(0);
	});
});

/** Payouts that cannot be paid for now, on a record as the writer would leave it. */
const stuckOn = (name: string, count: number): Promise<unknown> =>
	raw(name).updateOne(
		{},
		{
			$set: {
				unwritten: true,
				owed: Array.from({ length: count }, (_, index) => ({
					id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
					toId: ALICE,
					amount: 1_000_000,
					into: "raid-stake-back",
					parts: { "raid-stake-back": 1_000_000, "raid-won": 1_000_000 },
					returning: false,
					tries: 20,
					retryAt: Date.now() + DAY_MS,
				})),
			},
		},
	);

const owedOn = async (name: string): Promise<number> => ((await raw(name).findOne({}))?.["owed"] as unknown[]).length;

describeWithMongo("a record that many payouts are waiting on", () => {
	it("stays far below what one record can hold", async () => {
		await addToStash(GUILD, 1, "stash-catch");
		await stuckOn("mangostashes", OWED_LIMIT);
		const size = mongoose.mongo.BSON.calculateObjectSize((await raw("mangostashes").findOne({})) ?? {});
		expect(size).toBeLessThan(1024 ** 2 / 2);
	});

	it("draws no lottery until there is room, and keeps every ticket and the pot", async () => {
		await claimed([ALICE, BOB]);
		await raw("lotteries").updateOne({}, { $set: { nextDrawTime: new Date(0) } });
		await stuckOn("lotteries", OWED_LIMIT);
		expect(await claimDueDraw()).toBeNull();
		await ticket(CAROL);
		expect(await getLottery(GUILD)).toMatchObject({ prizePool: 300 });
		expect((await getLottery(GUILD))?.entries).toHaveLength(3);

		await raw("lotteries").updateOne({}, { $pop: { owed: 1 } });
		const drawn = await claimDueDraw();
		if (drawn === null) throw new Error("the draw was not claimed");
		expect(await recordDraw(drawn, wonBy(drawn))).toHaveLength(3);
		expect(await paidTo(CAROL)).toBe(100);
		expect(await owedOn("lotteries")).toBe(OWED_LIMIT - 1);
	});

	it("gives nothing out of a stash until there is room, and takes nothing out of it either", async () => {
		await fund(BOB, 0);
		await addToStash(GUILD, 20_000, "stash-catch");
		await stuckOn("mangostashes", OWED_LIMIT);
		const find = { share: 0.25, cap: 25_000, floor: 10_000 };
		expect(await payFromStash(GUILD, BOB, find)).toBeNull();
		expect(await getStash(GUILD)).toBe(20_000);
		expect(await owedOn("mangostashes")).toBe(OWED_LIMIT);

		await raw("mangostashes").updateOne({}, { $pop: { owed: 1 } });
		expect(await payFromStash(GUILD, BOB, find)).toBe(5000);
		expect(await paidTo(BOB)).toBe(5000);
	});

	it("starts neither a heist nor a raid on it until there is room", async () => {
		await heistOf(ALICE);
		await stuckOn("heists", OWED_LIMIT);
		await raw("heists").updateOne({}, { $set: { status: "done", crew: [] } });
		const next = { guildId: GUILD, channelId: "1", leaderId: BOB, stake: 10, startsAt: new Date() };
		expect(await openHeist(next)).toBeNull();
		await raw("heists").updateOne({}, { $pop: { owed: 1 } });
		expect(await openHeist(next)).toMatchObject({ status: "forming" });
		expect(await owedOn("heists")).toBe(OWED_LIMIT - 1);

		await addToBounty(GUILD, CAROL, ALICE, 5000);
		await stuckOn("bounties", OWED_LIMIT);
		const raid = { channelId: "1", leaderId: BOB, stake: 700, startsAt: new Date() };
		expect(await openRaid(GUILD, CAROL, raid, new Date())).toBeNull();
		await raw("bounties").updateOne({}, { $pop: { owed: 1 } });
		expect(await openRaid(GUILD, CAROL, raid, new Date())).toMatchObject({ status: "raiding" });
	});
});
