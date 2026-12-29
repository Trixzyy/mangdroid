import { setAccount } from "../helpers/economyAccount";
import { bookedIn, gapsIn, leftovers, liquidIn, NO_GAPS } from "../helpers/moneyRecord";
import { describeWithMongo } from "../helpers/mongo";
import { holdBack, seeded, stoppingAt, withCrashes } from "../helpers/unreliableDatabase";
import { DAY_MS } from "@config/constants";
import { Economy, type EconomyAccount } from "@database/models/economy.schema";
import { ActivityDay, MoneyDay } from "@database/models/economyDay.schema";
import { eraseUserData } from "@database/repositories/accountRepository";
import {
	accountHolder,
	findActivityDay,
	findMoneyDay,
	flushWaiting,
} from "@database/repositories/economyDayRepository";
import { economyLocked, ECONOMY_SHUT, lockEconomy, unlockEconomy } from "@database/repositories/economyLockRepository";
import { deposit, recordDeed, resetGuild, transfer } from "@database/repositories/economyRepository";
import {
	adjustWallet,
	closeAccount,
	debitWallet,
	deleteAccount,
	deliver,
	findAccount,
	finishClosing,
	getOrCreateAccount,
	sendMoney,
	writeWaitingTotals,
} from "@database/repositories/moneyRepository";

jest.mock("@database/repositories/tuningRepository", () => ({
	getTuning: jest.fn(() => Promise.resolve({ startingWallet: 0 })),
}));

const GUILD = "111111111111111111";
const OTHER = "111111111111111112";
const ALICE = "222222222222222222";
const BOB = "333333333333333333";
const CAROL = "444444444444444444";
const FROM_ALICE = accountHolder({ guildId: GUILD, userId: ALICE });
const today = new Date().toISOString().slice(0, 10);

const wallet = async (userId: string, guildId = GUILD): Promise<number> =>
	(await findAccount(guildId, userId))?.wallet ?? 0;

/** An account with this much in its wallet, booked, so the server's books start out balanced. */
async function funded(userId: string, amount: number, guildId = GUILD): Promise<void> {
	await adjustWallet(guildId, userId, amount, "staff-added");
}

/** Liquid and held money both, since every payment here goes from one to the other and back. */
async function balanced(guildId = GUILD): Promise<void> {
	expect(await gapsIn(guildId)).toEqual(NO_GAPS);
}

/** The writer's next passes after a restart, with nothing failing any more. */
async function recovered(now?: number): Promise<void> {
	for (let pass = 0; pass < 3; pass += 1) expect((await writeWaitingTotals(now)).failed).toEqual([]);
	expect(await leftovers()).toBe(0);
}

const pay = (fromId = ALICE, toId = BOB, amount = 10): ReturnType<typeof sendMoney> =>
	sendMoney({ guildId: GUILD, fromId, toId, amount, out: "transfer-sent", into: "transfer-received" });

/** Alice owing Bob `count` payments nobody has delivered, as an interrupted run leaves them. */
async function owing(count: number, amount = 10): Promise<void> {
	await funded(ALICE, count * amount);
	await getOrCreateAccount(GUILD, BOB);
	await Economy.updateOne(
		{ guildId: GUILD, userId: ALICE },
		{
			$inc: {
				wallet: -count * amount,
				[`waiting.${today}.money.transfer-sent.amount`]: -count * amount,
				[`waiting.${today}.money.transfer-sent.count`]: count,
				[`waiting.${today}.held.transfer-sent.amount`]: count * amount,
				[`waiting.${today}.held.transfer-sent.count`]: count,
			},
			$set: {
				unwritten: true,
				owed: Array.from({ length: count }, (_, index) => ({
					id: `note-${String(index)}`,
					toId: BOB,
					amount,
					into: "transfer-received",
				})),
			},
		},
	).exec();
}

const notes = async (): Promise<NonNullable<EconomyAccount["owed"]>> => (await findAccount(GUILD, ALICE))?.owed ?? [];

describeWithMongo("the money record", () => {
	it("books a change in the update that makes it, and adds the sums up by day without naming anybody", async () => {
		await funded(ALICE, 100);
		await adjustWallet(GUILD, ALICE, 40, "shift");
		await adjustWallet(GUILD, ALICE, 60, "shift");
		await adjustWallet(GUILD, BOB, 5, "shift");
		await debitWallet(GUILD, ALICE, 30, "item");
		expect((await findAccount(GUILD, ALICE))?.waiting?.[today]?.money).toEqual({
			"staff-added": { amount: 100, count: 1 },
			shift: { amount: 100, count: 2 },
			item: { amount: -30, count: 1 },
		});

		await recovered();
		const day = await findMoneyDay(GUILD, today);
		expect(day).toEqual({
			_id: `${GUILD}:${today}`,
			guildId: GUILD,
			day: today,
			applied: [],
			mark: expect.any(String),
			sources: {
				"staff-added": { amount: 100, count: 1 },
				shift: { amount: 105, count: 3 },
				item: { amount: -30, count: 1 },
			},
		});
		expect(JSON.stringify(day)).not.toMatch(new RegExp(`${ALICE}|${BOB}`));
	});

	it("books nothing for a charge that was refused or a payment of nothing", async () => {
		await funded(ALICE, 10);
		await recovered();
		expect(await debitWallet(GUILD, ALICE, 11, "item")).toBeNull();
		await adjustWallet(GUILD, ALICE, 0, "beg");
		expect((await findAccount(GUILD, ALICE))?.waiting).toBeUndefined();
	});

	it("refuses to book a source the wrong way round", async () => {
		await funded(ALICE, 10);
		await expect(adjustWallet(GUILD, ALICE, -5, "shift")).rejects.toThrow("only goes in");
		await expect(debitWallet(GUILD, ALICE, 5, "shift" as never)).rejects.toThrow("only goes in");
		expect(await wallet(ALICE)).toBe(10);
	});

	it("keeps activity in a record of its own, counting only the listed deeds", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		for (const deed of ["work", "work", "fish", "hunt", "scout", "contract", "sell", "feed", "heist", "daily"]) {
			await recordDeed(GUILD, ALICE, deed, 1, today, () => []);
		}
		await recovered();

		const day = await findActivityDay(GUILD, today);
		expect(day?.activities).toEqual({ shifts: 2, fishing: 1, hunting: 1, scouting: 1, contracts: 1 });
		expect(Object.keys(day ?? {}).sort()).toEqual(["_id", "activities", "applied", "day", "guildId", "mark"]);
		expect(await findMoneyDay(GUILD, today)).toBeNull();
	});

	it("keeps each day apart and writes an old one that was still waiting", async () => {
		await funded(ALICE, 10);
		await Economy.updateOne(
			{ guildId: GUILD, userId: ALICE },
			{ $set: { "waiting.2026-01-02.money.shift": { amount: 0, count: 3 } } },
		).exec();
		await recovered();
		expect((await findMoneyDay(GUILD, "2026-01-02"))?.sources).toEqual({ shift: { amount: 0, count: 3 } });
		expect((await findMoneyDay(GUILD, today))?.sources["staff-added"]).toEqual({ amount: 10, count: 1 });
	});
});

describeWithMongo("a batch on its way to the daily record", () => {
	it("is written once whichever write the bot stops around", async () => {
		let steps = 0;
		for (const when of ["before", "after"] as const) {
			for (let at = 1; ; at += 1) {
				await funded(ALICE, 100);
				await recordDeed(GUILD, ALICE, "work", 1, today, () => []);
				const got = await stoppingAt(at, when, writeWaitingTotals);
				await balanced();
				await recovered();
				steps += 1;
				expect((await findMoneyDay(GUILD, today))?.sources["staff-added"]).toEqual({
					amount: 100 * steps,
					count: steps,
				});
				expect((await findActivityDay(GUILD, today))?.activities.shifts).toBe(steps);
				if (!got) break;
			}
		}
		// Taking it, both records, letting go and forgetting its number in both, each stopped before and after.
		expect(steps).toBeGreaterThan(14);
	});

	/**
	 * The case deleting a batch's number the day after got wrong: a worker sleeps right before its write, everything is
	 * finished and forgotten by another, and only then does it wake up. The clock plays no part.
	 */
	it.each([
		["the money day", "economymoneydays"],
		["the activity day", "economyactivitydays"],
	])("is not added to %s again by a worker that wakes up after its number was forgotten", async (_name, collection) => {
		await funded(ALICE, 100);
		await recordDeed(GUILD, ALICE, "work", 1, today, () => []);
		const asleep = holdBack(collection, ([, update]) => JSON.stringify(update).includes('"$push"'));
		const slow = flushWaiting(accountHolder({ guildId: GUILD, userId: ALICE }));
		await asleep.reached;

		await writeWaitingTotals();
		expect((await MoneyDay.findOne().lean().exec())?.applied).toEqual([]);
		asleep.release();
		await slow;
		asleep.restore();

		expect((await findMoneyDay(GUILD, today))?.sources["staff-added"]).toEqual({ amount: 100, count: 1 });
		expect((await findActivityDay(GUILD, today))?.activities.shifts).toBe(1);
		await recovered();
	});

	it("keeps its number for as long as an account holds it, however long the bot was away", async () => {
		await funded(ALICE, 100);
		const longAgo = "2025-01-01";
		const flushing = { batch: "old", day: longAgo, totals: { money: { shift: { amount: 7, count: 1 } } } };
		await Economy.updateOne({ guildId: GUILD, userId: ALICE }, { $set: { flushing } }).exec();
		await MoneyDay.create({
			_id: `${GUILD}:${longAgo}`,
			guildId: GUILD,
			day: longAgo,
			applied: ["old", "finished"],
			mark: "m",
			sources: { shift: { amount: 7, count: 1 } },
		});
		// Somebody else's pass tidies up first, while this account still holds its batch.
		await Economy.updateOne({ guildId: GUILD, userId: ALICE }, { $unset: { unwritten: 1 } }).exec();
		await writeWaitingTotals();
		expect((await findMoneyDay(GUILD, longAgo))?.applied).toEqual(["old"]);

		await Economy.updateOne({ guildId: GUILD, userId: ALICE }, { $set: { unwritten: true } }).exec();
		await recovered();
		expect((await findMoneyDay(GUILD, longAgo))?.sources.shift).toEqual({ amount: 7, count: 1 });
	});

	it("adds up exactly with many members, four writers and crashes everywhere", async () => {
		const roll = seeded(7);
		const people = Array.from({ length: 12 }, (_, index) => `50000000000000000${String(index).padStart(2, "0")}`);
		for (const person of people) await funded(person, 1000);
		const act = async (): Promise<void> => {
			const from = people[Math.floor(roll() * people.length)] ?? ALICE;
			const to = people[Math.floor(roll() * people.length)] ?? BOB;
			const drawn = roll();
			if (drawn < 0.4) await adjustWallet(GUILD, from, 5, "shift");
			else if (drawn < 0.6) await debitWallet(GUILD, from, 3, "item");
			else if (drawn < 0.95) await pay(from, to, 4);
			else await deposit(GUILD, from, 1);
		};
		const crashes = await withCrashes(0.04, roll, async () => {
			for (let round = 0; round < 25; round += 1) {
				await Promise.all([
					...Array.from({ length: 16 }, () => act().catch(() => undefined)),
					...Array.from({ length: 4 }, () => writeWaitingTotals().catch(() => undefined)),
				]);
			}
		});
		expect(crashes).toBeGreaterThan(50);
		// Late enough that a payment put off by one of those crashes has its turn again.
		await recovered(Date.now() + DAY_MS);
		await balanced();
		const lines = await bookedIn(GUILD);
		// Every payment that left somebody arrived with somebody, once.
		expect(lines["transfer-received"]?.amount).toBe(-(lines["transfer-sent"]?.amount ?? 0));
		expect(lines["transfer-received"]?.count).toBe(lines["transfer-sent"]?.count);
	}, 120_000);
});

describeWithMongo("money on its way to another member", () => {
	it("arrives once whichever write the bot stops around", async () => {
		let sent = 0;
		for (const when of ["before", "after"] as const) {
			for (let at = 1; ; at += 1) {
				await setAccount(GUILD, ALICE, { wallet: 100 });
				await getOrCreateAccount(GUILD, BOB);
				const before = await wallet(BOB);
				const got = await stoppingAt(at, when, () => pay());
				await recovered();
				const left = 100 - (await wallet(ALICE));
				expect([0, 10]).toContain(left);
				expect((await wallet(BOB)) - before).toBe(left);
				sent += 1;
				if (!got) break;
			}
		}
		expect(sent).toBeGreaterThan(8);
	});

	/** With a list that kept the newest twenty, the first of these was paid again once twenty more had arrived. */
	it("is never paid again by a retry with far more than twenty others outstanding", async () => {
		await owing(60);
		const all = await notes();
		const [first] = all;
		if (first === undefined) throw new Error("no notes");

		// The first is paid in, but the bot stops before its note is cleared, and the other 59 arrive after it.
		await stoppingAt(2, "before", () => deliver(FROM_ALICE, first));
		expect(await wallet(BOB)).toBe(10);
		expect((await notes()).map((note) => note.id)).toContain(first.id);
		for (const note of all.slice(1)) await stoppingAt(2, "before", () => deliver(FROM_ALICE, note));
		const bob = await findAccount(GUILD, BOB);
		expect(bob?.wallet).toBe(600);
		expect(bob?.settled).toHaveLength(60);

		for (let retry = 0; retry < 3; retry += 1) await deliver(FROM_ALICE, first);
		await recovered();
		expect(await wallet(BOB)).toBe(600);
	});

	it("is paid once by many workers going through the same forty payments at once", async () => {
		await owing(40);
		const all = await notes();
		const worker = async (): Promise<void> => {
			for (const note of all) await deliver(FROM_ALICE, note).catch(() => undefined);
		};
		await Promise.all([worker(), worker(), worker(), writeWaitingTotals(), writeWaitingTotals()]);
		await recovered();
		expect(await wallet(BOB)).toBe(400);
	}, 60_000);

	it("is not paid again by a worker that wakes up after everything about it was forgotten", async () => {
		await owing(30);
		const [note] = await notes();
		if (note === undefined) throw new Error("no notes");
		const asleep = holdBack("economies", ([, update]) => JSON.stringify(update).includes('"$push":{"settled"'));
		const slow = deliver(FROM_ALICE, note);
		await asleep.reached;

		await writeWaitingTotals();
		expect(await wallet(BOB)).toBe(300);
		expect((await findAccount(GUILD, BOB))?.settled ?? []).toEqual([]);
		asleep.release();
		await slow;
		asleep.restore();
		expect(await wallet(BOB)).toBe(300);
		await recovered();
	});

	it("holds two transfers at once to the day's limit, and says no without booking anything", async () => {
		await funded(ALICE, 1000);
		const send = (): Promise<boolean> => transfer(GUILD, ALICE, BOB, 60, { day: today, limit: 100 });
		expect((await Promise.all([send(), send(), send()])).filter(Boolean)).toHaveLength(1);
		expect(await transfer(GUILD, ALICE, BOB, 40, { day: today, limit: 100 })).toBe(true);
		expect(await transfer(GUILD, ALICE, BOB, 60, { day: "2099-01-01", limit: 100 })).toBe(true);
		expect(await wallet(BOB)).toBe(160);
		await balanced();
	});

	it("still arrives when it could not be delivered at once", async () => {
		await funded(ALICE, 100);
		await getOrCreateAccount(GUILD, BOB);
		let answer: Awaited<ReturnType<typeof pay>> = null;
		await stoppingAt(2, "before", async () => (answer = await pay()));
		expect(answer).toMatchObject({ arrived: false, from: { wallet: 90 } });
		expect(await wallet(BOB)).toBe(0);
		await recovered();
		expect(await wallet(BOB)).toBe(10);
	});
});

describeWithMongo("an account that goes away", () => {
	it("has everything written first, whichever write the bot stops around", async () => {
		for (const when of ["before", "after"] as const) {
			for (let at = 1; ; at += 1) {
				await funded(ALICE, 100);
				await deposit(GUILD, ALICE, 40);
				await recordDeed(GUILD, ALICE, "work", 1, today, () => []);
				const got = await stoppingAt(at, when, () => deleteAccount(GUILD, ALICE));
				await balanced();
				await recovered();
				await deleteAccount(GUILD, ALICE);
				expect(await liquidIn(GUILD)).toBe(0);
				await balanced();
				if (!got) break;
			}
		}
		const day = await findMoneyDay(GUILD, today);
		expect(day?.sources["account-closed"]?.amount).toBe(-(day?.sources["staff-added"]?.amount ?? 0));
	});

	it("takes nothing more once it is closing, and a payment that comes too late opens a new one", async () => {
		await funded(ALICE, 100);
		await Economy.updateOne({ guildId: GUILD, userId: ALICE }, { $set: { shut: "closing", wallet: 0 } }).exec();
		expect(await debitWallet(GUILD, ALICE, 0, "item")).toBeNull();
		expect((await adjustWallet(GUILD, ALICE, 5, "daily")).wallet).toBe(5);
	});

	it("gives money on its way to it back to the sender, once, with the delivery racing it", async () => {
		for (let round = 0; round < 15; round += 1) {
			await setAccount(GUILD, ALICE, { wallet: 0 });
			await owing(1, 10);
			const [note] = await notes();
			if (note === undefined) throw new Error("no note");
			await Promise.all([
				deliver(FROM_ALICE, note).catch(() => undefined),
				deleteAccount(GUILD, BOB).catch(() => undefined),
				writeWaitingTotals(),
			]);
			await recovered();
			const line = await bookedIn(GUILD);
			// It arrived and was closed with the account, arrived in a new one, or came back: never two of them.
			const received = line["transfer-received"]?.count ?? 0;
			const returned = line["payment-returned"]?.count ?? 0;
			expect(received + returned).toBe(round + 1);
			await deleteAccount(GUILD, BOB);
			await deleteAccount(GUILD, ALICE);
		}
	}, 60_000);

	it("does not pay a sender back for a payment a sleeping worker then delivers", async () => {
		await owing(1);
		const [note] = await notes();
		if (note === undefined) throw new Error("no note");
		const asleep = holdBack("economies", ([, update]) => JSON.stringify(update).includes('"$push":{"settled"'));
		const slow = deliver(FROM_ALICE, note);
		await asleep.reached;
		await deleteAccount(GUILD, BOB);
		await getOrCreateAccount(GUILD, BOB);
		asleep.release();
		await slow;
		asleep.restore();
		expect([await wallet(ALICE), await wallet(BOB)]).toEqual([10, 0]);
	});

	it("does not deliver a payment as well as return it when the account was opened again in between", async () => {
		await owing(1);
		const [note] = await notes();
		if (note === undefined) throw new Error("no note");
		const asleep = holdBack("economies", ([, update]) => JSON.stringify(update).includes('"$push":{"settled"'));
		const slow = deliver(FROM_ALICE, note);
		await asleep.reached;
		// Whoever is erasing Bob found no account, and the sleeping delivery has opened one since.
		await finishClosing(GUILD, BOB);
		asleep.release();
		await slow;
		asleep.restore();
		expect([await wallet(ALICE), await wallet(BOB)]).toEqual([10, 0]);
	});

	it("closes two accounts that owe each other", async () => {
		await funded(ALICE, 10);
		await funded(BOB, 10);
		for (const [from, to] of [
			[ALICE, BOB],
			[BOB, ALICE],
		] as const) {
			await stoppingAt(2, "before", () => pay(from, to));
		}
		expect(await resetGuild(GUILD)).toBe(2);
		expect(await Economy.countDocuments({ guildId: GUILD }).exec()).toBe(0);
		await balanced();
	});

	it("stays open when its owner's reading of it is old, and is closed by the current one", async () => {
		const read = await getOrCreateAccount(GUILD, ALICE);
		await funded(ALICE, 5);
		expect(await closeAccount(read)).toBe(false);
		const now = await findAccount(GUILD, ALICE);
		if (now === null) throw new Error("no account");
		// Writing its totals changes nothing its owner would notice, so it does not get in the way of closing it.
		await writeWaitingTotals();
		expect(await closeAccount(now)).toBe(true);
	});

	it("leaves nothing that names somebody who had their data deleted, and other servers' sums as they were", async () => {
		await owing(3);
		await funded(BOB, 50, OTHER);
		await funded(CAROL, 7, OTHER);
		await recovered();
		await funded(CAROL, 1);
		await stoppingAt(2, "before", () => pay(ALICE, CAROL, 0));

		await eraseUserData(BOB);
		const kept = JSON.stringify([
			await Economy.find().lean().exec(),
			await MoneyDay.find().lean().exec(),
			await ActivityDay.find().lean().exec(),
		]);
		expect(kept).not.toContain(BOB);
		expect(await wallet(CAROL, OTHER)).toBe(7);
		expect((await findMoneyDay(OTHER, today))?.sources["account-closed"]).toEqual({ amount: -50, count: 1 });
		await balanced();
		await balanced(OTHER);
	});

	it("resets one server and touches no other", async () => {
		await funded(ALICE, 10);
		await funded(ALICE, 20, OTHER);
		const before = JSON.stringify(await Economy.find({ guildId: OTHER }).lean().exec());
		expect(await resetGuild(GUILD)).toBe(1);
		expect(JSON.stringify(await Economy.find({ guildId: OTHER }).lean().exec())).toBe(before);
		expect(await findMoneyDay(OTHER, today)).toBeNull();
	});
});

describeWithMongo("a server whose economy is shut", () => {
	it("refuses every change with a reason, in that server only, until it is opened", async () => {
		await funded(ALICE, 100);
		await funded(ALICE, 100, OTHER);
		await lockEconomy(GUILD, "test");
		expect(await economyLocked(GUILD)).toBe(true);
		for (const change of [
			() => adjustWallet(GUILD, ALICE, 5, "daily"),
			() => debitWallet(GUILD, ALICE, 5, "item"),
			() => deposit(GUILD, ALICE, 5),
			() => pay(),
			() => getOrCreateAccount(GUILD, CAROL),
			() => deleteAccount(GUILD, ALICE),
			() => resetGuild(GUILD),
		]) {
			await expect(change()).rejects.toThrow(ECONOMY_SHUT);
		}
		expect(await wallet(ALICE)).toBe(100);
		expect((await adjustWallet(OTHER, ALICE, 5, "daily")).wallet).toBe(105);

		await unlockEconomy(GUILD);
		expect((await adjustWallet(GUILD, ALICE, 5, "daily")).wallet).toBe(105);
		expect((await getOrCreateAccount(GUILD, CAROL)).shut).toBeUndefined();
	});

	/** What reading a marker first cannot promise: the change was allowed when it began, and lands after the lock. */
	it("refuses a change that began before the lock and reaches the database after it", async () => {
		await funded(ALICE, 100);
		const asleep = holdBack("economies", ([, update]) => JSON.stringify(update).includes(".shift.amount"));
		const late = adjustWallet(GUILD, ALICE, 5, "shift").then(
			() => "paid",
			(error: Error) => error.message,
		);
		await asleep.reached;
		await lockEconomy(GUILD, "test");
		asleep.release();
		expect(await late).toBe(ECONOMY_SHUT);
		asleep.restore();
		expect(await wallet(ALICE)).toBe(100);
	});

	it("keeps an account opened in the middle of locking from being used", async () => {
		const asleep = holdBack("economies", ([, update]) => JSON.stringify(update).includes('"$setOnInsert"'));
		const opening = adjustWallet(GUILD, ALICE, 5, "daily").then(
			() => "paid",
			(error: Error) => error.message,
		);
		await asleep.reached;
		await lockEconomy(GUILD, "test");
		asleep.release();
		expect(await opening).toBe(ECONOMY_SHUT);
		asleep.restore();
		expect(await wallet(ALICE)).toBe(0);
		await unlockEconomy(GUILD);
		expect((await adjustWallet(GUILD, ALICE, 5, "daily")).wallet).toBe(5);
	});

	it("keeps a payment that comes back while it is shut, without naming who it was for, and pays it after", async () => {
		await owing(2);
		await funded(BOB, 5);
		await lockEconomy(GUILD, "maintenance");

		await eraseUserData(BOB);
		expect(await wallet(ALICE)).toBe(0);
		expect(JSON.stringify(await Economy.find().lean().exec())).not.toContain(BOB);

		await unlockEconomy(GUILD);
		await recovered();
		expect(await wallet(ALICE)).toBe(20);
		await balanced();
	});

	it("is left alone by the writer, and Delete my data still works there without paying anybody", async () => {
		await owing(2);
		await lockEconomy(GUILD, "test");
		const before = await wallet(ALICE);
		await writeWaitingTotals();
		expect((await findAccount(GUILD, ALICE))?.owed).toHaveLength(2);
		await eraseUserData(BOB);
		expect(await wallet(ALICE)).toBe(before);
		expect(JSON.stringify(await Economy.find().lean().exec())).not.toContain(BOB);
	});
});
