import mongoose from "mongoose";
import { booksOf, gapsIn, leftovers, NO_GAPS, wealthIn } from "../../helpers/moneyRecord";
import { describeWithMongo } from "../../helpers/mongo";
import { addToStash } from "../../helpers/stash";
import { holdBack, seeded, stoppingAt, withCrashes } from "../../helpers/unreliableDatabase";
import { DAY_MS, SECOND_MS } from "@config/constants";
import { type MoneySource } from "@config/moneySources";
import { Bounty } from "@database/models/bounty.schema";
import { Economy } from "@database/models/economy.schema";
import { ActivityDay, MoneyDay } from "@database/models/economyDay.schema";
import { Heist } from "@database/models/heist.schema";
import { Lottery } from "@database/models/lottery.schema";
import { MangoStashEntry } from "@database/models/mangoStash.schema";
import { type OwedNote } from "@database/models/moneyBook.schema";
import { eraseUserData } from "@database/repositories/accountRepository";
import {
	addLoot,
	addToBounty,
	claimRaid,
	dropBountiesOn,
	findBounty,
	openRaid,
	payDefender,
	payRaider,
	payRaidPoster,
	purgeBounties,
} from "@database/repositories/bountyRepository";
import { heistHolder } from "@database/repositories/economyDayRepository";
import { lockEconomy, unlockEconomy } from "@database/repositories/economyLockRepository";
import { resetGuild } from "@database/repositories/economyRepository";
import {
	addGear,
	claimHeist,
	deleteHeist,
	findHeist,
	openHeist,
	payCrew,
	purgeHeists,
	refundHeist,
	settleGear,
} from "@database/repositories/heistRepository";
import {
	addEntry,
	claimDueDraw,
	deleteLottery,
	getLottery,
	recordDraw,
	saveLottery,
} from "@database/repositories/lotteryRepository";
import { getStash, payFromStash, purgeStash } from "@database/repositories/mangoStashRepository";
import {
	adjustWallet,
	closeAccount,
	debitWallet,
	deleteAccount,
	deliver,
	findAccount,
	writeWaitingTotals,
} from "@database/repositories/moneyRepository";
import { purgeRetiredCasino, refundRetiredCasino } from "@database/repositories/retiredCasinoRepository";
import { writeEconomyTotals } from "@jobs/economyTotals.util";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/tuningRepository", () => ({
	...jest.requireActual<object>("@database/repositories/tuningRepository"),
	getTuning: jest.fn(() => Promise.resolve({ startingWallet: 0 })),
}));

const GUILD = "900000000000000001";
const OTHER = "900000000000000002";
const [ALICE, BOB, CAROL] = ["100000000000000001", "100000000000000002", "100000000000000003"] as const;
const FIND = { share: 0.25, cap: 25_000, floor: 10_000 };

const fund = (id: string, amount: number, guildId = GUILD) => adjustWallet(guildId, id, amount, "staff-added");
const walletOf = async (id: string, guildId = GUILD): Promise<number> => (await findAccount(guildId, id))?.wallet ?? 0;
const raw = (name: string): mongoose.Collection => mongoose.connection.collection(name);
const paidAs = async (source: MoneySource, guildId = GUILD): Promise<{ amount: number; count: number }> =>
	(await booksOf(guildId)).money[source] ?? { amount: 0, count: 0 };

async function heist(guildId = GUILD): Promise<void> {
	await fund(ALICE, 2000, guildId);
	await debitWallet(guildId, ALICE, 1000, "heist-stake");
	await openHeist({ guildId, channelId: "1", leaderId: ALICE, stake: 1000, startsAt: new Date() });
}

/** Bob's bounty on Carol, raided by Alice, claimed with this outcome. */
async function raid(outcome: "won" | "lost"): Promise<void> {
	await fund(BOB, 5000);
	await debitWallet(GUILD, BOB, 5000, "bounty-posted");
	await addToBounty(GUILD, CAROL, BOB, 5000);
	await fund(CAROL, 10);
	await fund(ALICE, 700);
	await debitWallet(GUILD, ALICE, 700, "raid-stake");
	const start = { channelId: "1", leaderId: ALICE, stake: 700, startsAt: new Date() };
	await openRaid(GUILD, CAROL, start, new Date());
	await claimRaid(GUILD, CAROL, outcome, 0.5, new Date());
}

async function lottery(entrants: readonly string[], guildId = GUILD): Promise<void> {
	await saveLottery(guildId, {
		entryFee: 100,
		basePrizePool: 0,
		maxWinners: 50,
		nextDrawTime: new Date(Date.now() + DAY_MS),
		announcementChannelId: "1",
		lastModifiedBy: "1",
	});
	for (const userId of entrants) {
		await fund(userId, 100, guildId);
		await debitWallet(guildId, userId, 100, "lottery-ticket");
		await addEntry(guildId, { userId, userTag: "x", tickets: 1 }, 100);
	}
}

/** Pays everybody in the pot their own ticket back, once for as long as anybody is in it. */
async function draw(guildId = GUILD): Promise<void> {
	if (((await getLottery(guildId))?.entries ?? []).length === 0) return;
	await Lottery.updateOne({ guildId }, { $set: { nextDrawTime: new Date(Date.now() - DAY_MS) } }).exec();
	const drawn = await claimDueDraw();
	if (drawn === null) return;
	const winners = drawn.entries.map(({ userId, userTag }) => ({ userId, userTag, prizeAmount: 100 }));
	const totals = { totalPrizePool: drawn.prizePool, totalTickets: drawn.entries.length };
	await recordDraw(drawn, { drawTime: new Date(), ...totals, winners });
}

/** Only what the writer does, with no help from a game's own recovery, by three workers at once and more than once. */
async function recovered(): Promise<void> {
	for (let pass = 0; pass < 2; pass += 1) {
		await Promise.all([writeWaitingTotals(), writeWaitingTotals(), writeWaitingTotals()]);
	}
	expect((await writeWaitingTotals()).failed).toEqual([]);
}

async function emptied(): Promise<void> {
	const used = [Economy, Heist, Bounty, Lottery, MangoStashEntry, MoneyDay, ActivityDay] as {
		deleteMany: (where: object) => PromiseLike<unknown>;
	}[];
	await Promise.all([
		...used.map((records) => records.deleteMany({})),
		...["casinohands", "rouletterounds"].map((name) => raw(name).deleteMany({})),
	]);
}

afterEach(async () => {
	jest.restoreAllMocks();
	if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) await emptied();
});

/** Each way held money reaches a wallet: who gets it, how much, and as which sources. */
const PAYOUTS: [name: string, to: string, sources: MoneySource[], amount: number, () => unknown, () => unknown][] = [
	["a heist's win", ALICE, ["heist-stake-back", "heist-won"], 1800, heist, () => payCrew(GUILD, ALICE, 1000, 800)],
	["a heist called off", ALICE, ["heist-stake-back"], 1000, heist, () => refundHeist(GUILD)],
	[
		"the rest of what gear held",
		ALICE,
		["heist-gear-back"],
		150,
		async () => {
			await heist();
			await debitWallet(GUILD, ALICE, 250, "heist-gear");
			await addGear(GUILD, { userId: ALICE, held: 250 });
		},
		() => settleGear(GUILD, { userId: ALICE, held: 250 }, 100),
	],
	[
		"a raider's stake and share",
		ALICE,
		["raid-stake-back", "raid-won"],
		5700,
		async () => {
			await raid("won");
			await addLoot(GUILD, CAROL, 0, 5000);
		},
		() => payRaider(GUILD, CAROL, { userId: ALICE, stake: 700, joinedAt: new Date() }, 5000),
	],
	[
		"a stake lost to the target",
		CAROL,
		["raid-defended"],
		700,
		() => raid("lost"),
		() => payDefender(GUILD, CAROL, { userId: ALICE, stake: 700, joinedAt: new Date() }),
	],
	[
		"a poster's share back after a raid",
		BOB,
		["bounty-back"],
		4500,
		() => raid("lost"),
		() => payRaidPoster(GUILD, CAROL, { userId: BOB, amount: 5000 }, 4500),
	],
	[
		"a bounty that ends",
		BOB,
		["bounty-back"],
		5000,
		async () => {
			await fund(BOB, 5000);
			await debitWallet(GUILD, BOB, 5000, "bounty-posted");
			await addToBounty(GUILD, CAROL, BOB, 5000);
		},
		() => dropBountiesOn(CAROL),
	],
	["a lottery prize", ALICE, ["lottery-prize"], 100, () => lottery([ALICE]), () => draw()],
	[
		"a find in the stash",
		ALICE,
		["stash-found"],
		2500,
		async () => {
			// Whoever is out scouting has an account.
			await fund(ALICE, 1);
			await addToStash(GUILD, 10_000, "stash-catch");
		},
		// The second time there is too little left, as there is for a real second trip.
		() => payFromStash(GUILD, ALICE, FIND),
	],
	[
		"a hand of the removed casino",
		ALICE,
		["casino-refund"],
		400,
		() => raw("casinohands").insertOne({ guildId: GUILD, userId: ALICE, staked: 400 }),
		refundRetiredCasino,
	],
	[
		"a table of the removed casino",
		ALICE,
		["casino-refund"],
		90,
		() =>
			raw("rouletterounds").insertOne({
				guildId: GUILD,
				status: "betting",
				players: { [ALICE]: { bets: [{ amount: 90 }] } },
			}),
		refundRetiredCasino,
	],
];

describeWithMongo("a payout out of held money", () => {
	it.each(PAYOUTS)(
		"%s arrives once, wherever a stop falls and however often it is run again",
		async (_name, to, sources, amount, prepare, pay) => {
			const seen = { nothing: 0, owed: 0, paid: 0 };
			for (const when of ["before", "after"] as const) {
				for (let at = 1; ; at += 1) {
					await emptied();
					await prepare();
					// Nothing else is left to write, so it is the payout alone that brings the writer to the record.
					await writeWaitingTotals();
					const before = await walletOf(to);
					const wealth = await wealthIn(GUILD);
					const got = await stoppingAt(at, when, () => Promise.resolve().then(pay));

					const arrived = (await walletOf(to)) - before;
					const owed = await owedNotes();
					expect([0, amount]).toContain(arrived);
					if (arrived > 0) seen.paid += 1;
					else if (owed.length > 0) seen.owed += 1;
					else {
						// Nothing was written down as owed, so nothing may have left where it was held either.
						seen.nothing += 1;
						expect(await wealthIn(GUILD)).toEqual(wealth);
					}

					await recovered();
					const promised = arrived > 0 || owed.length > 0;
					expect({ at, when, paid: (await walletOf(to)) - before }).toEqual({ at, when, paid: promised ? amount : 0 });

					await pay();
					await recovered();
					expect({ at, when, paid: (await walletOf(to)) - before }).toEqual({ at, when, paid: amount });
					for (const source of sources) expect((await paidAs(source)).count).toBe(1);
					expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
					expect(await owedNotes()).toEqual([]);
					if (!got) break;
				}
			}
			expect(Math.min(seen.nothing, seen.owed, seen.paid)).toBeGreaterThan(0);
		},
		120_000,
	);

	it("is not paid again by a worker that wakes up after everything about it was forgotten", async () => {
		await heist();
		const asleep = holdBack("economies", ([, update]) => JSON.stringify(update).includes('"$push":{"settled"'));
		const slow = payCrew(GUILD, ALICE, 1000, 500);
		await asleep.reached;
		await recovered();
		expect(await walletOf(ALICE)).toBe(2500);
		expect((await findAccount(GUILD, ALICE))?.settled).toBeUndefined();

		asleep.release();
		await slow;
		asleep.restore();
		await recovered();
		expect(await walletOf(ALICE)).toBe(2500);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("is paid once each by many workers going through the same thirty prizes at once, in each server", async () => {
		const crowd = Array.from({ length: 30 }, (_, index) => `2000000000000000${String(10 + index)}`);
		for (const guildId of [GUILD, OTHER]) await lottery(crowd, guildId);
		// The first writes are the claim, then the draw with what it owes, then the first prize.
		await stoppingAt(4, "before", () => draw());
		await stoppingAt(4, "before", () => draw(OTHER));
		expect(await owedNotes()).toHaveLength(60);

		const crashes = await withCrashes(0.05, seeded(3), async () => {
			await Promise.all(Array.from({ length: 6 }, () => writeWaitingTotals().catch(() => undefined)));
		});
		expect(crashes).toBeGreaterThan(5);
		await recoveredAt(Date.now() + DAY_MS);
		for (const guildId of [GUILD, OTHER]) {
			for (const id of crowd) expect(await walletOf(id, guildId)).toBe(100);
			expect(await paidAs("lottery-prize", guildId)).toEqual({ amount: 3000, count: 30 });
			expect(await gapsIn(guildId)).toEqual(NO_GAPS);
		}
		expect(await leftovers()).toBe(0);
	}, 60_000);
});

/** Every payout somebody is still owed by a game, wherever it is written. */
async function owedNotes(): Promise<OwedNote[]> {
	const names = ["heists", "bounties", "lotteries", "mangostashes", "casinohands", "rouletterounds"];
	const rows = await Promise.all(
		names.map((name) =>
			raw(name)
				.find({ "owed.0": { $exists: true } })
				.toArray(),
		),
	);
	return rows.flat().flatMap((row) => row["owed"] as OwedNote[]);
}

/** The writer's passes at a time when whatever was put off is due again. */
async function recoveredAt(now: number): Promise<void> {
	for (let pass = 0; pass < 3; pass += 1) expect((await writeWaitingTotals(now)).failed).toEqual([]);
}

/** An account no payment can be added to, as one edited by hand can be. */
const breakAccount = (userId: string) => raw("economies").updateOne({ userId }, { $set: { wallet: "broken" } });
const mendAccount = (userId: string) => raw("economies").updateOne({ userId }, { $set: { wallet: 0 } });

describeWithMongo("a payout to an account that is not there", () => {
	it("opens an account for somebody who has none any more, and pays them", async () => {
		await heist();
		await deleteAccount(GUILD, ALICE);
		await payCrew(GUILD, ALICE, 1000);
		expect(await walletOf(ALICE)).toBe(1000);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it.each<[string, () => Promise<unknown>]>([
		[
			"closed by its owner",
			async () => {
				const account = await findAccount(GUILD, ALICE);
				if (account !== null) await closeAccount(account);
			},
		],
		["wiped by staff", () => deleteAccount(GUILD, ALICE)],
		["wiped with the whole server", () => resetGuild(GUILD)],
	])("arrives once, before or after the account is %s", async (_name, close) => {
		for (const when of ["before", "after"] as const) {
			for (let at = 1; ; at += 1) {
				await emptied();
				await heist();
				const got = await stoppingAt(at, when, () => payCrew(GUILD, ALICE, 1000));
				await close();
				await recovered();
				await payCrew(GUILD, ALICE, 1000);
				await recovered();
				expect({ at, when, ...(await paidAs("heist-stake-back")) }).toEqual({ at, when, amount: 1000, count: 1 });
				expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
				await deleteHeist(GUILD);
				if (!got) break;
			}
		}
	});

	it("ends with the data of somebody who is erased, booked as ended, unless it had already arrived", async () => {
		const outcomes = new Set<string>();
		for (const when of ["before", "after"] as const) {
			for (let at = 1; ; at += 1) {
				await emptied();
				await heist();
				const got = await stoppingAt(at, when, () => payCrew(GUILD, ALICE, 1000));
				await eraseUserData(ALICE);
				await recovered();

				const { held, money } = await booksOf(GUILD);
				const ended = held["held-closed"]?.amount ?? 0;
				const paid = money["heist-stake-back"]?.amount ?? 0;
				expect({ at, when, total: paid - ended }).toEqual({ at, when, total: 1000 });
				outcomes.add(paid > 0 ? "paid" : "ended");
				expect(await findAccount(GUILD, ALICE)).toBeNull();
				expect(
					JSON.stringify(
						await raw("heists")
							.find({ "owed.0": { $exists: true } })
							.toArray(),
					),
				).toBe("[]");
				expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
				if (!got) break;
			}
		}
		expect(outcomes).toEqual(new Set(["paid", "ended"]));
	});

	it("is not paid by a sleeping worker once it was ended for somebody erased", async () => {
		await heist();
		const asleep = holdBack("economies", ([, update]) => JSON.stringify(update).includes('"$push":{"settled"'));
		const slow = payCrew(GUILD, ALICE, 1000);
		await asleep.reached;
		await eraseUserData(ALICE);
		asleep.release();
		await slow;
		asleep.restore();
		await recovered();
		expect(await findAccount(GUILD, ALICE)).toBeNull();
		expect((await paidAs("heist-stake-back")).amount).toBe(0);
		expect((await booksOf(GUILD)).held["held-closed"]?.amount).toBe(-1000);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("waits while the server's economy is shut, uncounted as a failure, and arrives once it opens", async () => {
		await heist();
		await stoppingAt(2, "before", () => payCrew(GUILD, ALICE, 1000));
		await lockEconomy(GUILD, "maintenance");
		expect((await writeWaitingTotals()).failed).toEqual([]);
		await deleteHeist(GUILD);
		const [note] = await owedNotes();
		expect(note).toMatchObject({ toId: ALICE, amount: 1000 });
		expect(note?.tries).toBeUndefined();
		await unlockEconomy(GUILD);
		await recovered();
		expect(await walletOf(ALICE)).toBe(2000);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});
});

describeWithMongo("a payout that cannot be made", () => {
	it("is tried less and less, reported for somebody to look at, and paid once the account is mended", async () => {
		await lottery([ALICE, BOB]);
		await breakAccount(ALICE);
		await draw();
		expect(await walletOf(BOB)).toBe(100);

		let now = Date.now();
		const waits: number[] = [];
		let stuck = 0;
		for (let tries = 1; tries <= 16; tries += 1) {
			const { failed } = await writeWaitingTotals(now);
			expect(failed).toHaveLength(1);
			if (failed[0]?.stuck !== undefined) stuck += 1;
			const [note] = await owedNotes();
			expect(note?.tries).toBe(tries);
			waits.push((note?.retryAt ?? 0) - now);
			// Not its turn yet, so nothing is tried and nothing is reported.
			expect((await writeWaitingTotals((note?.retryAt ?? 0) - 1)).failed).toEqual([]);
			now = note?.retryAt ?? 0;
		}
		expect(waits.slice(0, 3)).toEqual([10, 20, 40].map((seconds) => seconds * SECOND_MS));
		expect(waits.slice(-2)).toEqual([DAY_MS, DAY_MS]);
		expect(stuck).toBe(7);

		const client = createMockClient();
		const logged = jest.spyOn(client.logger, "error");
		await writeEconomyTotals(client, now);
		expect(logged).toHaveBeenCalledWith(
			expect.objectContaining({
				guildId: GUILD,
				id: expect.any(String) as unknown,
				into: "lottery-prize",
				amount: 100,
			}),
			expect.stringContaining("needs looking at"),
		);
		expect(JSON.stringify(logged.mock.calls)).not.toContain(ALICE);

		await mendAccount(ALICE);
		await recoveredAt(now + 2 * DAY_MS);
		expect(await walletOf(ALICE)).toBe(100);
		expect((await gapsIn(GUILD)).undelivered).toBe(0);
		expect(await leftovers()).toBe(0);
	});

	it("does not keep the next heist from opening, nor go with the one it came from", async () => {
		await heist();
		await breakAccount(ALICE);
		await claimHeist(GUILD);
		expect(await refundHeist(GUILD)).toEqual([ALICE]);
		expect(await findHeist(GUILD)).toBeNull();
		await purgeHeists(GUILD);

		await fund(BOB, 500);
		await debitWallet(GUILD, BOB, 500, "heist-stake");
		const next = { guildId: GUILD, channelId: "2", leaderId: BOB, stake: 500, startsAt: new Date() };
		expect(await openHeist(next)).toMatchObject({ status: "forming", stake: 500, messageId: null });
		expect(await openHeist({ ...next, leaderId: CAROL })).toBeNull();
		expect(await refundHeist(GUILD)).toEqual([BOB]);
		expect(await walletOf(BOB)).toBe(500);

		await mendAccount(ALICE);
		await recoveredAt(Date.now() + DAY_MS);
		expect(await walletOf(ALICE)).toBe(1000);
		expect(await raw("heists").countDocuments({})).toBe(0);
		expect((await gapsIn(GUILD)).held).toBe(0);
	});

	it("keeps neither the data of a bounty's target nor the next bounty on them waiting", async () => {
		await raid("lost");
		await breakAccount(BOB);
		await eraseUserData(CAROL);
		expect(await findBounty(GUILD, CAROL)).toBeNull();
		expect(JSON.stringify(await raw("bounties").find({}).toArray())).not.toContain(CAROL);
		expect(await owedNotes()).toMatchObject([{ toId: BOB, amount: 5000 }]);

		await fund(ALICE, 5000);
		await debitWallet(GUILD, ALICE, 5000, "bounty-posted");
		expect(await addToBounty(GUILD, CAROL, ALICE, 5000)).toMatchObject({ pot: 5000, status: "open" });
		await purgeBounties(GUILD);

		await mendAccount(BOB);
		await recoveredAt(Date.now() + DAY_MS);
		expect(await walletOf(BOB)).toBe(5000);
		expect(await raw("bounties").countDocuments({})).toBe(0);
		expect((await gapsIn(GUILD)).held).toBe(0);
	});

	it("stays with a deleted lottery, and with the new one set up in its place", async () => {
		await lottery([ALICE]);
		await breakAccount(ALICE);
		await draw();
		expect(await deleteLottery(GUILD)).toBe(true);
		expect(await getLottery(GUILD)).toBeNull();
		await lottery([BOB]);
		expect(await getLottery(GUILD)).toMatchObject({ prizePool: 100, history: [], isActive: true, maxWinners: 50 });
		expect((await getLottery(GUILD))?.entries).toHaveLength(1);

		await mendAccount(ALICE);
		await recoveredAt(Date.now() + DAY_MS);
		expect(await walletOf(ALICE)).toBe(100);
		expect((await getLottery(GUILD))?.prizePool).toBe(100);
		expect((await gapsIn(GUILD)).held).toBe(0);
	});

	it("outlives a stash and the removed casino's records when the server is left", async () => {
		await addToStash(GUILD, 20_000, "stash-catch");
		await fund(ALICE, 1);
		await breakAccount(ALICE);
		expect(await payFromStash(GUILD, ALICE, FIND)).toBe(5000);
		await raw("casinohands").insertOne({ guildId: GUILD, userId: ALICE, staked: 30 });
		await refundRetiredCasino();
		await purgeStash(GUILD);
		await purgeRetiredCasino(GUILD);
		expect(await getStash(GUILD)).toBe(0);
		expect(await owedNotes()).toHaveLength(2);

		await mendAccount(ALICE);
		await recoveredAt(Date.now() + DAY_MS);
		expect(await walletOf(ALICE)).toBe(5030);
		expect(await raw("casinohands").countDocuments({})).toBe(0);
		expect((await gapsIn(GUILD)).held).toBe(0);
	});
});

describeWithMongo("a payout on its way", () => {
	it("is refused for nothing, and for a source that only goes out", async () => {
		await heist();
		await expect(payCrew(GUILD, ALICE, 0)).rejects.toThrow("nothing");
		await expect(payCrew(GUILD, ALICE, 1000, -5)).rejects.toThrow("only goes in");
		expect((await findHeist(GUILD))?.crew).toHaveLength(1);
	});

	it("is not touched by another server's workers or by a payment of the same id elsewhere", async () => {
		await heist();
		await heist(OTHER);
		await stoppingAt(2, "before", () => payCrew(GUILD, ALICE, 1000));
		const [note] = await owedNotes();
		if (note === undefined) throw new Error("no note");
		await deliver(heistHolder(OTHER), note);
		expect([await walletOf(ALICE), await walletOf(ALICE, OTHER)]).toEqual([1000, 1000]);
		await recovered();
		expect([await walletOf(ALICE), await walletOf(ALICE, OTHER)]).toEqual([2000, 1000]);
		expect((await findHeist(OTHER))?.crew).toHaveLength(1);
	});
});
