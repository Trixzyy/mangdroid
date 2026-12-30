import mongoose from "mongoose";
import { setAccount } from "../../helpers/economyAccount";
import { booksOf, gapsIn, leftovers, NO_GAPS, wealthIn } from "../../helpers/moneyRecord";
import { describeWithMongo } from "../../helpers/mongo";
import { holdBack, seeded, stoppingAt, withCrashes } from "../../helpers/unreliableDatabase";
import { BOUNTIES, DAY_MS } from "@config/constants";
import { type MoneySource } from "@config/moneySources";
import { type EconomyAccount } from "@database/models/economy.schema";
import { eraseUserData } from "@database/repositories/accountRepository";
import { findBounty, openBounty } from "@database/repositories/bountyRepository";
import { OWED_LIMIT } from "@database/repositories/economyDayRepository";
import { lockEconomy, unlockEconomy } from "@database/repositories/economyLockRepository";
import {
	adjustBank,
	adjustWallet,
	closeAccount,
	findAccount,
	placeMoney,
	resetGuild,
	takeCatches,
	takeWalletShare,
} from "@database/repositories/economyRepository";
import { findHeist, purgeHeists, refundHeist } from "@database/repositories/heistRepository";
import {
	claimDueDraw,
	deleteLottery,
	getLottery,
	recordDraw,
	saveLottery,
} from "@database/repositories/lotteryRepository";
import { getStash, purgeStash } from "@database/repositories/mangoStashRepository";
import { writeWaitingTotals } from "@database/repositories/moneyRepository";
import { beginRaid, joinRaidAs, placeBounty, playRaid, recoverRaids } from "@lib/economy/bountyActions.util";
import { sellStack } from "@lib/economy/gatherActions.util";
import { beginHeist, buyGear, joinHeist } from "@lib/economy/heistActions.util";
import { buyTickets } from "@lib/economy/lotteryCard.util";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/tuningRepository", () => ({
	...jest.requireActual<object>("@database/repositories/tuningRepository"),
	getTuning: jest.fn(async () => ({
		...(await jest
			.requireActual<{ getTuning: (id: string) => Promise<object> }>("@database/repositories/tuningRepository")
			.getTuning("0")),
		startingWallet: 0,
	})),
}));

const GUILD = "900000000000000001";
const CHANNEL = "400000000000000001";
const [ALICE, BOB, CAROL, DAVE] = [
	"100000000000000001",
	"100000000000000002",
	"100000000000000003",
	"100000000000000004",
] as const;
const STAKE = 1000;
const POT = BOUNTIES.minAmount;
const client = createMockClient({ channels: { fetch: jest.fn(() => Promise.resolve(null)) } } as never);

const raw = (name: string): mongoose.Collection => mongoose.connection.collection(name);
const fund = (id: string, amount: number): Promise<unknown> => adjustWallet(GUILD, id, amount, "staff-added");
const account = async (id: string): Promise<EconomyAccount | null> => findAccount(GUILD, id);
const walletOf = async (id: string): Promise<number> => (await account(id))?.wallet ?? 0;
const booked = async (source: MoneySource): Promise<{ amount: number; count: number }> =>
	(await booksOf(GUILD)).money[source] ?? { amount: 0, count: 0 };

async function collections(): Promise<string[]> {
	return ((await mongoose.connection.db?.listCollections().toArray()) ?? []).map(({ name }) => name);
}

async function emptied(): Promise<void> {
	await Promise.all((await collections()).map((name) => raw(name).deleteMany({})));
}

async function placesNaming(userId: string): Promise<string[]> {
	const found: string[] = [];
	for (const name of await collections()) {
		if (JSON.stringify(await raw(name).find({}).toArray()).includes(userId)) found.push(name);
	}
	return found;
}

/** Only what the writer does, by three workers at once and more than once, long enough after the stop. */
async function recovered(): Promise<void> {
	const later = Date.now() + DAY_MS;
	for (let pass = 0; pass < 2; pass += 1) {
		await Promise.all([writeWaitingTotals(later), writeWaitingTotals(later), writeWaitingTotals(later)]);
	}
	expect((await writeWaitingTotals(later)).failed).toEqual([]);
}

async function settledUp(): Promise<void> {
	expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	expect(await leftovers()).toBe(0);
}

const heist = () => beginHeist({ guildId: GUILD, channelId: CHANNEL, leaderId: ALICE, stake: STAKE });
const bounty = (posterId: string = DAVE) => placeBounty({ guildId: GUILD, posterId, targetId: CAROL, amount: POT });
const raid = () => beginRaid({ guildId: GUILD, channelId: CHANNEL, leaderId: ALICE, targetId: CAROL });
const ticket = (id: string = BOB) => buyTickets(GUILD, { id, username: "somebody" }, 2);

async function lottery(entryFee = 100): Promise<void> {
	await saveLottery(GUILD, {
		isActive: true,
		isFrozen: false,
		entryFee,
		basePrizePool: 0,
		maxWinners: 1,
		frequency: "daily",
		nextDrawTime: new Date(Date.now() + DAY_MS),
		announcementChannelId: CHANNEL,
		lastModifiedBy: "1",
	});
}

async function crowd(): Promise<void> {
	for (const id of [ALICE, BOB, DAVE]) await fund(id, 50_000);
	await adjustBank(GUILD, CAROL, 200_000, "staff-added");
}

interface Operation {
	name: string;
	who: string;
	collection: string;
	sources: { out: MoneySource; back?: MoneySource };
	prepare: () => Promise<unknown>;
	run: () => Promise<unknown>;
	/** How often the money is in there. */
	taken: () => Promise<number>;
	/** What one of them takes. */
	amount: number;
	/** Running it again after it worked is another purchase rather than a refusal. */
	repeats?: boolean;
}

const crewed = async (id: string): Promise<number> =>
	((await findHeist(GUILD))?.crew ?? []).filter(({ userId }) => userId === id).length;
const raiding = async (id: string): Promise<number> =>
	((await findBounty(GUILD, CAROL))?.raid?.crew ?? []).filter(({ userId }) => userId === id).length;

const RAID_STAKE = 5000;
const OPERATIONS: Operation[] = [
	{
		name: "opening a heist",
		who: ALICE,
		collection: "heists",
		sources: { out: "heist-stake", back: "heist-stake-back" },
		prepare: () => Promise.resolve(),
		run: heist,
		taken: () => crewed(ALICE),
		amount: STAKE,
	},
	{
		name: "joining a heist",
		who: BOB,
		collection: "heists",
		sources: { out: "heist-stake", back: "heist-stake-back" },
		prepare: heist,
		run: () => joinHeist(GUILD, BOB),
		taken: () => crewed(BOB),
		amount: STAKE,
	},
	{
		name: "buying a heist's gear",
		who: ALICE,
		collection: "heists",
		sources: { out: "heist-gear", back: "heist-gear-back" },
		prepare: heist,
		run: () => buyGear(GUILD, ALICE),
		taken: async () => ((await findHeist(GUILD))?.gear ? 1 : 0),
		amount: 250,
	},
	{
		name: "opening a raid",
		who: ALICE,
		collection: "bounties",
		sources: { out: "raid-stake", back: "raid-stake-back" },
		prepare: bounty,
		run: raid,
		taken: () => raiding(ALICE),
		amount: RAID_STAKE,
	},
	{
		name: "joining a raid",
		who: BOB,
		collection: "bounties",
		sources: { out: "raid-stake", back: "raid-stake-back" },
		prepare: async () => {
			await bounty();
			await raid();
		},
		run: () => joinRaidAs(GUILD, CAROL, BOB),
		taken: () => raiding(BOB),
		amount: RAID_STAKE,
	},
	{
		name: "a first ticket",
		who: BOB,
		collection: "lotteries",
		sources: { out: "lottery-ticket", back: "lottery-ticket-back" },
		prepare: lottery,
		run: () => ticket(),
		taken: async () => ((await getLottery(GUILD))?.prizePool ?? 0) / 200,
		amount: 200,
		repeats: true,
	},
	{
		name: "a first bounty on somebody",
		who: DAVE,
		collection: "bounties",
		sources: { out: "bounty-posted", back: "bounty-back" },
		prepare: () => Promise.resolve(),
		run: () => bounty(),
		taken: async () => ((await findBounty(GUILD, CAROL))?.pot ?? 0) / POT,
		amount: POT,
		repeats: true,
	},
	{
		name: "adding to a bounty",
		who: BOB,
		collection: "bounties",
		sources: { out: "bounty-posted", back: "bounty-back" },
		prepare: () => bounty(),
		run: () => bounty(BOB),
		taken: async () => ((await findBounty(GUILD, CAROL))?.pot ?? 0) / POT - 1,
		amount: POT,
		repeats: true,
	},
	{
		name: "Mango taking from a wallet",
		who: BOB,
		collection: "mangostashes",
		sources: { out: "stash-robbed" },
		prepare: () => Promise.resolve(),
		run: () => takeWalletShare(GUILD, BOB, 0.15, 500),
		taken: async () => (await getStash(GUILD)) / 500,
		amount: 500,
		repeats: true,
	},
];

const wealthOf = async (id: string): Promise<number> => (await walletOf(id)) + ((await account(id))?.bank ?? 0);

/** What an account still says is on its way in, and what the games say they took in and have not let go of. */
async function onTheWay(): Promise<{ notes: number; receipts: number }> {
	const notes = await raw("economies").countDocuments({ "owed.placing": { $exists: true } });
	let receipts = 0;
	for (const name of ["heists", "bounties", "lotteries", "mangostashes"]) {
		receipts += await raw(name).countDocuments({ "settled.0": { $exists: true } });
	}
	return { notes, receipts };
}

const TAKES_IN = (args: unknown[]): boolean => JSON.stringify(args[1] ?? {}).includes('"settled":"');

afterEach(async () => {
	jest.restoreAllMocks();
	if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) await emptied();
});

describeWithMongo("money on its way into a game", () => {
	it.each(OPERATIONS)(
		"$name happens once or not at all, wherever a stop falls and however often it is run again",
		async ({ who, sources, prepare, run, taken, amount, repeats = false }) => {
			const seen = { nothing: 0, taken: 0, both: 0 };
			for (const when of ["before", "after"] as const) {
				for (let at = 1; ; at += 1) {
					await emptied();
					await crowd();
					await prepare();
					await recovered();
					const before = await wealthOf(who);
					const wealth = await wealthIn(GUILD);
					const got = await stoppingAt(at, when, run);

					// Whatever is missing from the wallet is on a note or in the game, at every moment in between.
					const { notes, receipts } = await onTheWay();
					const left = before - (await wealthOf(who));
					expect([0, amount]).toContain(left);
					if (left > 0) expect(notes + (await taken())).toBeGreaterThan(0);
					else expect(await wealthIn(GUILD)).toEqual(wealth);
					seen[left === 0 ? "nothing" : receipts === 0 ? "taken" : "both"] += 1;

					await recovered();
					const did = await taken();
					// The stash is the one that finishes: nobody has to be there for it to take what it is owed.
					expect([0, 1]).toContain(did);
					if (sources.back === undefined) expect(did).toBe(left / amount);
					expect({ at, when, left: before - (await wealthOf(who)) }).toEqual({ at, when, left: did * amount });
					const back = sources.back === undefined ? 0 : (await booked(sources.back)).amount;
					expect(back).toBe(left - did * amount);
					await settledUp();

					await run().catch(() => undefined);
					await recovered();
					const times = repeats ? did + 1 : 1;
					expect({ at, when, taken: await taken() }).toEqual({ at, when, taken: times });
					expect(before - (await wealthOf(who))).toBe(times * amount);
					await settledUp();
					if (!got) break;
				}
			}
			expect(Math.min(seen.nothing, seen.taken, seen.both)).toBeGreaterThan(0);
		},
		120_000,
	);

	it.each(OPERATIONS.filter(({ sources }) => sources.back !== undefined))(
		"$name gives the money back once when it is refused, wherever a stop falls",
		async ({ who, collection, sources, prepare, amount }) => {
			const back = sources.back ?? "payment-returned";
			let returned = 0;
			for (const when of ["before", "after"] as const) {
				for (let at = 1; ; at += 1) {
					await emptied();
					await crowd();
					await prepare();
					const id = await openBounty(GUILD, CAROL);
					const before = await wealthOf(who);
					const booksBefore = (await booked(back)).amount;
					const into = { heists: "heist", bounties: "bounty", lotteries: "lottery" }[collection] as "heist";
					const got = await stoppingAt(at, when, () =>
						placeMoney(
							{
								guildId: GUILD,
								userId: who,
								amount,
								into,
								id,
								out: sources.out as "heist-stake",
								back: back as "daily",
							},
							() => Promise.resolve(null),
						),
					);
					await recovered();
					expect({ at, when, wealth: await wealthOf(who) }).toEqual({ at, when, wealth: before });
					const { amount: total } = await booked(back);
					expect([0, amount]).toContain(total - booksBefore);
					if (total > booksBefore) returned += 1;
					await settledUp();
					if (!got) break;
				}
			}
			expect(returned).toBeGreaterThan(1);
		},
		60_000,
	);

	it.each(OPERATIONS.filter(({ sources }) => sources.back !== undefined))(
		"$name is refused to somebody who wakes up after the money was given back",
		async ({ name, who, collection, prepare, run, taken, amount }) => {
			await crowd();
			await prepare();
			const before = await wealthOf(who);
			const asleep = holdBack(collection, TAKES_IN);
			const slow = run().catch(() => undefined);
			await asleep.reached;
			expect(before - (await wealthOf(who))).toBe(amount);
			await recovered();
			expect(await wealthOf(who)).toBe(before);

			asleep.release();
			await slow;
			asleep.restore();
			await recovered();
			// Somebody still waiting for a bounty to be placed has it placed after all, with money taken a second time.
			const did = await taken();
			expect(did).toBe(name.includes("bounty") ? 1 : 0);
			expect(await wealthOf(who)).toBe(before - did * amount);
			await settledUp();
		},
	);

	it.each(OPERATIONS)(
		"$name is not given back once it is in, by anybody",
		async ({ who, prepare, run, taken, amount }) => {
			await crowd();
			await prepare();
			const before = await wealthOf(who);
			const asleep = holdBack("economies", ([, update]) => JSON.stringify(update).includes('"$pull":{"owed"'));
			const slow = run();
			await asleep.reached;
			expect(await onTheWay()).toEqual({ notes: 1, receipts: 1 });
			await recovered();
			asleep.release();
			await slow;
			asleep.restore();
			await recovered();
			expect(await taken()).toBe(1);
			expect(before - (await wealthOf(who))).toBe(amount);
			await settledUp();
		},
	);
});

describeWithMongo("a game that ends while money is on its way into it", () => {
	beforeEach(crowd);

	/** What the holding back stops at, what ends the game meanwhile, and whoever was putting money in. */
	const ENDINGS: [name: string, Operation["name"], () => Promise<unknown>][] = [
		["a heist called off", "joining a heist", () => refundHeist(GUILD)],
		["a heist whose server the bot leaves", "buying a heist's gear", () => purgeHeists(GUILD)],
		["a raid that is called off", "joining a raid", () => recoverRaids(client)],
		["a lottery that is deleted", "a first ticket", () => deleteLottery(GUILD)],
	];
	it.each(ENDINGS)("%s hands it straight back", async (_name, name, end) => {
		const op = OPERATIONS.find((operation) => operation.name === name);
		if (op === undefined) throw new Error(name);
		await op.prepare();
		const before = await wealthOf(BOB);
		const asleep = holdBack(op.collection, TAKES_IN);
		const slow = op.run().catch(() => undefined);
		await asleep.reached;
		await end();
		asleep.release();
		await slow;
		asleep.restore();
		await recovered();
		if (op.who === BOB) expect(await wealthOf(BOB)).toBe(before);
		expect(await wealthOf(ALICE)).toBe(50_000);
		await settledUp();
	});

	it("does not put a stake into the next heist, even one with the same stake on the same record", async () => {
		await heist();
		const asleep = holdBack("heists", TAKES_IN);
		const slow = joinHeist(GUILD, BOB);
		await asleep.reached;
		await refundHeist(GUILD);
		await beginHeist({ guildId: GUILD, channelId: CHANNEL, leaderId: DAVE, stake: STAKE, now: Date.now() + 5 });
		asleep.release();
		expect(await slow).toEqual({ kind: "full" });
		asleep.restore();
		expect((await findHeist(GUILD))?.crew.map(({ userId }) => userId)).toEqual([DAVE]);
		expect(await walletOf(BOB)).toBe(50_000);
		await refundHeist(GUILD);
		await recovered();
		await settledUp();
	});
});

describeWithMongo("a ticket for a lottery that is replaced or changed while it is bought", () => {
	beforeEach(crowd);

	const PRIZE = 100;
	const idOf = async (): Promise<string> => String((await raw("lotteries").findOne({ guildId: GUILD }))?._id);

	/** Leaves the lottery owing a prize that cannot be paid yet, so once deleted its record stays for the next one. */
	async function owePrize(): Promise<void> {
		await buyTickets(GUILD, { id: ALICE, username: "somebody" }, 1);
		await raw("lotteries").updateOne({ guildId: GUILD }, { $set: { nextDrawTime: new Date(0) } });
		await raw("economies").updateOne({ userId: ALICE }, { $set: { wallet: "broken" } });
		const drawn = await claimDueDraw();
		if (drawn === null) throw new Error("no draw was due");
		await recordDraw(drawn, {
			drawTime: new Date(),
			totalPrizePool: PRIZE,
			totalTickets: 1,
			winners: [{ userId: ALICE, userTag: "somebody", prizeAmount: PRIZE }],
		});
	}
	const payPrize = () => raw("economies").updateOne({ userId: ALICE }, { $set: { wallet: 50_000 - PRIZE } });

	const REPLACED = [
		{ record: "a new record", sameRecord: false },
		{ record: "the same record", sameRecord: true },
	].flatMap((place) => [
		{ ...place, price: "another price", fee: 150, older: false },
		{ ...place, price: "the same price", fee: 100, older: false },
		{ ...place, price: "the same price, after one from before generations", fee: 100, older: true },
	]);
	it.each(REPLACED)("comes back and never enters the next one on $record at $price", async (replaced) => {
		const { sameRecord, fee, older } = replaced;
		await lottery();
		if (older) await raw("lotteries").updateOne({ guildId: GUILD }, { $unset: { generation: 1 } });
		if (sameRecord) await owePrize();
		const first = await idOf();

		const asleep = holdBack("lotteries", TAKES_IN);
		const slow = buyTickets(GUILD, { id: BOB, username: "somebody" }, 2, 100).catch((error: unknown) => error);
		await asleep.reached;
		expect(await walletOf(BOB)).toBe(49_800);
		expect(await deleteLottery(GUILD)).toBe(true);
		await lottery(fee);
		expect((await idOf()) === first).toBe(sameRecord);
		asleep.release();
		expect(await slow).toMatchObject({ message: expect.stringContaining("You have been refunded") });
		asleep.restore();

		const untouched = async (): Promise<void> => {
			expect(await getLottery(GUILD)).toMatchObject({ entries: [], prizePool: 0, entryFee: fee });
			expect(await walletOf(BOB)).toBe(50_000);
			expect(await booked("lottery-ticket-back")).toEqual({ amount: 200, count: 1 });
			expect(await onTheWay()).toEqual({ notes: 0, receipts: 0 });
			expect(await walletOf(ALICE)).toBe(50_000);
			await settledUp();
		};
		if (sameRecord) await payPrize();
		await recovered();
		await untouched();

		// The same press again shows the old price, which is refused before anything is taken.
		if (fee !== 100) {
			await expect(buyTickets(GUILD, { id: BOB, username: "somebody" }, 2, 100)).rejects.toThrow("Nothing was taken");
			await recovered();
			await untouched();
		}

		await buyTickets(GUILD, { id: BOB, username: "somebody" }, 2, fee);
		await recovered();
		expect(await getLottery(GUILD)).toMatchObject({ prizePool: 2 * fee, entries: [{ userId: BOB, tickets: 2 }] });
		expect(await walletOf(BOB)).toBe(50_000 - 2 * fee);
		await settledUp();
	});

	it.each([
		["a buyer with no ticket yet", false],
		["a buyer who has some", true],
	])("comes back when only the price changed meanwhile, for %s", async (_name, had) => {
		await lottery();
		if (had) await ticket();
		const before = { wallet: await walletOf(BOB), pool: (await getLottery(GUILD))?.prizePool };
		const asleep = holdBack("lotteries", TAKES_IN);
		const slow = ticket().catch((error: unknown) => error);
		await asleep.reached;
		await saveLottery(GUILD, { entryFee: 150, lastModifiedBy: "1" });
		asleep.release();
		expect(await slow).toMatchObject({ message: expect.stringContaining("You have been refunded") });
		asleep.restore();
		await recovered();
		expect({ wallet: await walletOf(BOB), pool: (await getLottery(GUILD))?.prizePool }).toEqual(before);
		await settledUp();
	});

	it.each([
		["with a generation", false],
		["from before generations", true],
	])("still gets into a lottery %s whose other settings changed meanwhile", async (_name, older) => {
		await lottery();
		if (older) await raw("lotteries").updateOne({ guildId: GUILD }, { $unset: { generation: 1 } });
		const asleep = holdBack("lotteries", TAKES_IN);
		const slow = ticket();
		await asleep.reached;
		await saveLottery(GUILD, { maxWinners: 3, basePrizePool: 40, lastModifiedBy: "1" });
		asleep.release();
		await slow;
		asleep.restore();
		await recovered();
		expect(await getLottery(GUILD)).toMatchObject({ prizePool: 200, maxWinners: 3 });
		expect(await walletOf(BOB)).toBe(49_800);
		await settledUp();
	});
});

describeWithMongo("a won raid's loot", () => {
	it("is on the raid or back in the bank wherever a stop falls, and never lost among the refunds", async () => {
		const ends = { shared: 0, calledOff: 0 };
		for (const when of ["before", "after"] as const) {
			for (let at = 1; ; at += 1) {
				await emptied();
				await crowd();
				await bounty();
				await raid();
				await joinRaidAs(GUILD, CAROL, BOB);
				await recovered();
				const total = (await wealthIn(GUILD)).liquid + (await wealthIn(GUILD)).held;
				const got = await stoppingAt(at, when, () => playRaid(client, GUILD, CAROL, () => 0));
				await recovered();
				await recoverRaids(client);
				await recovered();

				const { "pot-left": rounding = { amount: 0 } } = (await booksOf(GUILD)).held;
				expect(rounding.amount).toBeGreaterThan(-2);
				const after = await wealthIn(GUILD);
				expect({ at, when, total: after.liquid + after.held }).toEqual({ at, when, total: total + rounding.amount });
				const won = (await booked("raid-won")).amount > 0;
				ends[won ? "shared" : "calledOff"] += 1;
				if (!won) {
					expect((await account(CAROL))?.bank).toBe(200_000);
					expect((await findBounty(GUILD, CAROL))?.pot).toBe(POT);
					expect([await walletOf(ALICE), await walletOf(BOB)]).toEqual([50_000, 50_000]);
				}
				await settledUp();
				if (!got) break;
			}
		}
		expect(Math.min(ends.shared, ends.calledOff)).toBeGreaterThan(0);
	}, 60_000);

	it("goes back to the bank when somebody else calls the raid off before it lands", async () => {
		await crowd();
		await bounty();
		await raid();
		await joinRaidAs(GUILD, CAROL, BOB);
		const asleep = holdBack("bounties", TAKES_IN);
		const slow = playRaid(client, GUILD, CAROL, () => 0);
		await asleep.reached;
		expect((await account(CAROL))?.bank).toBeLessThan(200_000);
		// Between its first refund and its last, which is when loot arriving would have nobody to go to.
		const refunding = holdBack("bounties", ([, update]) => JSON.stringify(update).includes('"$pull":{"raid.crew"'));
		const recovering = recoverRaids(client);
		await refunding.reached;
		asleep.release();
		await slow;
		refunding.release();
		await recovering;
		refunding.restore();
		asleep.restore();
		await recovered();
		expect((await account(CAROL))?.bank).toBe(200_000);
		expect((await booksOf(GUILD)).held["pot-left"]).toBeUndefined();
		expect((await findBounty(GUILD, CAROL))?.pot).toBe(POT);
		await settledUp();
	});
});

describeWithMongo("catches", () => {
	const bag = (quantity: number) =>
		setAccount(GUILD, BOB, {
			economyVersion: 1,
			wallet: 0,
			firstSteps: ["sell"],
			bag: [{ itemId: "salmon", quantity }],
		});
	const held = async (): Promise<number> => (await account(BOB))?.bag?.[0]?.quantity ?? 0;

	it("are in the bag or paid for wherever a stop falls while they are sold, and paid for once", async () => {
		await bag(3);
		const price = (await sellStack(GUILD, BOB, "salmon")).coins;
		expect(price).toBeGreaterThan(0);
		for (const when of ["before", "after"] as const) {
			for (let at = 1; ; at += 1) {
				await emptied();
				await bag(3);
				const got = await stoppingAt(at, when, () => sellStack(GUILD, BOB, "salmon"));
				expect([
					[3, 0],
					[0, price],
				]).toContainEqual([await held(), await walletOf(BOB)]);
				await Promise.all([sellStack(GUILD, BOB, "salmon"), sellStack(GUILD, BOB, "salmon")]);
				await recovered();
				expect([await held(), await walletOf(BOB)]).toEqual([0, price]);
				expect(await booked("catch-sold")).toEqual({ amount: price, count: 1 });
				await settledUp();
				if (!got) break;
			}
		}
	}, 60_000);

	it("Mango takes are in the bag or in the stash wherever a stop falls", async () => {
		const seen = new Set<number>();
		for (const when of ["before", "after"] as const) {
			for (let at = 1; ; at += 1) {
				await emptied();
				await bag(30);
				const take = () => takeCatches(GUILD, BOB, { itemId: "salmon", quantity: 30 }, 4500);
				const got = await stoppingAt(at, when, take);
				await recovered();
				const kept = await held();
				seen.add(kept);
				expect({ at, when, kept, stash: await getStash(GUILD) }).toEqual({
					at,
					when,
					kept,
					stash: kept === 0 ? 4500 : 0,
				});
				await settledUp();
				expect(await take()).toBe(kept > 0);
				await recovered();
				expect([await held(), await getStash(GUILD)]).toEqual([0, 4500]);
				await settledUp();
				if (!got) break;
			}
		}
		expect([...seen].sort()).toEqual([0, 30]);
	}, 60_000);

	it("go into the stash once each while many are taken and finders and writers are at it too", async () => {
		const people = Array.from({ length: 20 }, (_, index) => `2000000000000000${String(10 + index)}`);
		for (const id of people) await fund(id, 10_000);
		const later = Date.now() + DAY_MS;
		await withCrashes(0.05, seeded(9), async () => {
			await Promise.all([
				...people.map((id) => takeWalletShare(GUILD, id, 0.15, 5000).catch(() => 0)),
				...Array.from({ length: 4 }, () => writeWaitingTotals(later).catch(() => undefined)),
			]);
		});
		for (let pass = 0; pass < 3; pass += 1) await writeWaitingTotals(Date.now() + 3 * DAY_MS);
		let taken = 0;
		for (const id of people) taken += 10_000 - (await walletOf(id));
		expect(taken).toBeGreaterThan(0);
		expect(await getStash(GUILD)).toBe(taken);
		await settledUp();
	}, 60_000);

	it("still reach the stash when their owner closes the account, or the stash was cleared meanwhile", async () => {
		await crowd();
		await stoppingAt(2, "before", () => takeWalletShare(GUILD, BOB, 0.15, 500));
		const bob = await account(BOB);
		if (bob === null) throw new Error("no account");
		expect(await closeAccount(bob)).toBe(true);
		expect(await getStash(GUILD)).toBe(500);

		await stoppingAt(2, "before", () => takeWalletShare(GUILD, DAVE, 0.15, 500));
		await purgeStash(GUILD);
		await recovered();
		expect(await getStash(GUILD)).toBe(500);
		await settledUp();
	});
});

describeWithMongo("whoever is deleted, shut out or too busy", () => {
	beforeEach(crowd);

	it.each(OPERATIONS)("$name brings nobody back whose data was deleted meanwhile", async (op) => {
		await op.prepare();
		const asleep = holdBack(op.collection, TAKES_IN);
		const slow = op.run().catch(() => undefined);
		await asleep.reached;
		const erasing = eraseUserData(op.who);
		await erasing;
		asleep.release();
		await slow;
		asleep.restore();
		await recovered();
		expect(await placesNaming(op.who)).toEqual([]);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it.each(OPERATIONS)(
		"$name leaves nobody named whose data is deleted right after a stop",
		async (op) => {
			for (let at = 1; ; at += 1) {
				await emptied();
				await crowd();
				await op.prepare();
				const got = await stoppingAt(at, "after", op.run);
				await eraseUserData(op.who);
				await recovered();
				expect({ at, places: await placesNaming(op.who) }).toEqual({ at, places: [] });
				expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
				if (!got) break;
			}
		},
		60_000,
	);

	it("puts no bounty on somebody whose data was deleted while it was being placed", async () => {
		const asleep = holdBack("bounties", TAKES_IN);
		const slow = bounty().catch((error: unknown) => error);
		await asleep.reached;
		await eraseUserData(CAROL);
		asleep.release();
		expect(await slow).toBeInstanceOf(Error);
		asleep.restore();
		await recovered();
		expect(await placesNaming(CAROL)).toEqual([]);
		expect(await walletOf(DAVE)).toBe(50_000);
		await settledUp();
	});

	it("ends a bounty placed on somebody between the deletion of the others on them and of their account", async () => {
		const closing = holdBack("economies", ([, update]) => JSON.stringify(update).includes('"shut":"closing"'));
		const erasing = eraseUserData(CAROL);
		await closing.reached;
		await bounty();
		closing.release();
		await erasing;
		closing.restore();
		await recovered();
		expect(await placesNaming(CAROL)).toEqual([]);
		expect(await walletOf(DAVE)).toBe(50_000);
		await settledUp();
	});

	it("waits in a server whose economy is shut, and goes back when it opens", async () => {
		await heist();
		await stoppingAt(2, "before", () => joinHeist(GUILD, BOB));
		expect(await walletOf(BOB)).toBe(49_000);
		await lockEconomy(GUILD, "maintenance");
		await recovered();
		expect(await walletOf(BOB)).toBe(49_000);
		await expect(joinHeist(GUILD, DAVE)).rejects.toThrow();
		expect(await walletOf(DAVE)).toBe(50_000);
		await unlockEconomy(GUILD);
		await recovered();
		expect(await walletOf(BOB)).toBe(50_000);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("goes back after the server opens again when the economy was shut as it was refused", async () => {
		await heist();
		const asleep = holdBack("heists", TAKES_IN);
		const slow = joinHeist(GUILD, BOB).catch(() => undefined);
		await asleep.reached;
		await refundHeist(GUILD);
		await lockEconomy(GUILD, "maintenance");
		asleep.release();
		await slow;
		asleep.restore();
		expect(await walletOf(BOB)).toBe(49_000);
		await unlockEconomy(GUILD);
		await recovered();
		expect(await walletOf(BOB)).toBe(50_000);
		await settledUp();
	});

	it("ends with everything else when the server's economy is reset, and a sleeper brings nothing back", async () => {
		for (const { prepare, run, collection } of OPERATIONS) {
			await emptied();
			await crowd();
			await prepare();
			const asleep = holdBack(collection, TAKES_IN);
			const slow = run().catch(() => undefined);
			await asleep.reached;
			await resetGuild(GUILD);
			const held = (await wealthIn(GUILD)).held;
			asleep.release();
			await slow;
			asleep.restore();
			expect((await wealthIn(GUILD)).held).toBe(held);
			expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
		}
	});

	it("takes nothing from an account that cannot hold another note, and says why", async () => {
		await heist();
		const note = { toId: DAVE, amount: 0, into: "transfer-received", retryAt: Date.now() + 9 * DAY_MS };
		const owed = Array.from({ length: OWED_LIMIT }, (_, index) => ({ ...note, id: `n${String(index)}` }));
		await raw("economies").updateOne({ userId: BOB }, { $set: { owed } });
		await expect(joinHeist(GUILD, BOB)).rejects.toThrow(/still on its way/);
		expect(await takeWalletShare(GUILD, BOB, 0.15, 500)).toBe(0);
		expect(await walletOf(BOB)).toBe(50_000);
		expect((await account(BOB))?.owed).toHaveLength(OWED_LIMIT);
		expect(await crewed(BOB)).toBe(0);
	});

	it("gives the money back rather than overfill a game that still has a thousand to let go of", async () => {
		await lottery();
		const settled = Array.from({ length: OWED_LIMIT }, (_, index) => `s${String(index)}`);
		await raw("lotteries").updateOne({}, { $set: { settled, unwritten: true } });
		await expect(ticket()).rejects.toThrow(/refunded/);
		expect(await walletOf(BOB)).toBe(50_000);
		// None of them has a note any more, so the writer clears them and tickets sell again.
		await recovered();
		await ticket();
		expect((await getLottery(GUILD))?.prizePool).toBe(200);
		await recovered();
		await settledUp();
	}, 60_000);
});

describeWithMongo("many at once", () => {
	const people = Array.from({ length: 24 }, (_, index) => `2000000000000000${String(10 + index)}`);

	it("sells every ticket that was paid for, to a crowd pressing at the same moment", async () => {
		await lottery();
		for (const id of people) await fund(id, 200);
		const told = await Promise.allSettled(people.map((id) => ticket(id)));
		expect(told.filter(({ status }) => status === "rejected")).toEqual([]);
		expect((await getLottery(GUILD))?.prizePool).toBe(200 * people.length);
		await recovered();
		await settledUp();
	});

	it("leaves everybody with the money or the place, through crashes and writers that give up on them early", async () => {
		await crowd();
		for (const id of people) await fund(id, 10_000);
		await lottery();
		await heist();
		await bounty();
		await raid();
		const later = Date.now() + DAY_MS;
		const crashes = await withCrashes(0.03, seeded(21), async () => {
			await Promise.all([
				...people.flatMap((id) =>
					[() => joinHeist(GUILD, id), () => joinRaidAs(GUILD, CAROL, id), () => ticket(id)].map((press) =>
						press().catch(() => undefined),
					),
				),
				...Array.from({ length: 4 }, async () => {
					for (let pass = 0; pass < 5; pass += 1) await writeWaitingTotals(later).catch(() => undefined);
				}),
			]);
		});
		expect(crashes).toBeGreaterThan(10);
		for (let pass = 0; pass < 3; pass += 1) await writeWaitingTotals(Date.now() + 3 * DAY_MS);

		const [there, wanted, pot] = [await findHeist(GUILD), await findBounty(GUILD, CAROL), await getLottery(GUILD)];
		for (const id of people) {
			const stake = (await crewed(id)) * (there?.stake ?? 0);
			const raider = wanted?.raid?.crew.find(({ userId }) => userId === id)?.stake ?? 0;
			const tickets = (pot?.entries.find(({ userId }) => userId === id)?.tickets ?? 0) * 100;
			expect({ id, all: (await walletOf(id)) + stake + raider + tickets }).toEqual({ id, all: 10_000 });
		}
		await settledUp();
	}, 60_000);
});
