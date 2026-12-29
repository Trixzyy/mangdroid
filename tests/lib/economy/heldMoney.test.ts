import { gapsIn, leftovers, NO_GAPS, booksOf, totalOf, wealthIn } from "../../helpers/moneyRecord";
import { describeWithMongo } from "../../helpers/mongo";
import { holdBack, seeded, stoppingAt, withCrashes } from "../../helpers/unreliableDatabase";
import { BOUNTIES } from "@config/constants";
import { Bounty } from "@database/models/bounty.schema";
import { Economy } from "@database/models/economy.schema";
import { ActivityDay, MoneyDay } from "@database/models/economyDay.schema";
import { Heist } from "@database/models/heist.schema";
import { Lottery } from "@database/models/lottery.schema";
import { MangoStashEntry } from "@database/models/mangoStash.schema";
import { eraseUserData } from "@database/repositories/accountRepository";
import { dropBountiesOn, findBounty, purgeBounties } from "@database/repositories/bountyRepository";
import { adjustBank, adjustWallet, findAccount, resetGuild } from "@database/repositories/economyRepository";
import { findHeist, purgeHeists, refundHeist } from "@database/repositories/heistRepository";
import { deleteLottery, getLottery, saveLottery } from "@database/repositories/lotteryRepository";
import { addToStash, getStash, purgeStash, takeFromStash } from "@database/repositories/mangoStashRepository";
import { sendMoney, writeWaitingTotals } from "@database/repositories/moneyRepository";
import { runLotteryDraws } from "@jobs/lotteryDraw.util";
import { beginRaid, joinRaidAs, placeBounty, playRaid, recoverRaids } from "@lib/economy/bountyActions.util";
import { beginHeist, buyGear, joinHeist, playHeist } from "@lib/economy/heistActions.util";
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
const OTHER = "900000000000000002";
const CHANNEL = "400000000000000001";
const [ALICE, BOB, CAROL, DAVE] = [
	"100000000000000001",
	"100000000000000002",
	"100000000000000003",
	"100000000000000004",
] as const;
const client = createMockClient({ channels: { fetch: jest.fn(() => Promise.resolve(null)) } } as never);

const fund = async (id: string, amount: number, guildId = GUILD): Promise<void> => {
	await adjustWallet(guildId, id, amount, "staff-added");
};
const walletOf = async (id: string, guildId = GUILD): Promise<number> => (await findAccount(guildId, id))?.wallet ?? 0;

async function heist(guildId = GUILD): Promise<void> {
	await beginHeist({ guildId, channelId: CHANNEL, leaderId: ALICE, stake: 1000 });
	await joinHeist(guildId, BOB);
}

async function raid(): Promise<void> {
	await placeBounty({ guildId: GUILD, posterId: DAVE, targetId: CAROL, amount: 20_001 });
	await beginRaid({ guildId: GUILD, channelId: CHANNEL, leaderId: ALICE, targetId: CAROL });
	await joinRaidAs(GUILD, CAROL, BOB);
}

async function lottery(maxWinners = 2): Promise<void> {
	await saveLottery(GUILD, {
		isActive: true,
		isFrozen: false,
		entryFee: 101,
		basePrizePool: 50,
		maxWinners,
		frequency: "daily",
		nextDrawTime: new Date(Date.now() + 60_000),
		announcementChannelId: CHANNEL,
		lastModifiedBy: "1",
	});
	await buyTickets(GUILD, { id: ALICE, username: "alice" }, 2);
	await buyTickets(GUILD, { id: BOB, username: "bob" }, 1);
}

async function draw(): Promise<void> {
	await Lottery.updateOne({ guildId: GUILD }, { $set: { nextDrawTime: new Date(0) } }).exec();
	await runLotteryDraws(client);
}

async function crowd(): Promise<void> {
	await fund(ALICE, 30_000);
	await fund(BOB, 30_000);
	await adjustBank(GUILD, CAROL, 200_000, "staff-added");
	await fund(DAVE, 50_000);
}

/** What the bot does after a restart: hands back or finishes what was under way, then writes what was waiting. */
async function restarted(): Promise<void> {
	await refundHeist(GUILD);
	await recoverRaids(client);
	for (let pass = 0; pass < 3; pass += 1) expect((await writeWaitingTotals()).failed).toEqual([]);
	expect(await leftovers()).toBe(0);
}

const heldLines = async (guildId = GUILD): Promise<Record<string, number>> =>
	Object.fromEntries(Object.entries((await booksOf(guildId)).held).map(([source, sum]) => [source, sum.amount]));

beforeEach(() => jest.spyOn(Math, "random").mockReturnValue(0));
afterEach(() => jest.restoreAllMocks());

describeWithMongo("money the bot holds", () => {
	beforeEach(crowd);

	it("counts stakes and gear while a heist forms, and only the gear's price is lost when it is won", async () => {
		await heist();
		await buyGear(GUILD, BOB);
		const gear = (await findHeist(GUILD))?.gear?.held ?? 0;
		expect((await wealthIn(GUILD)).held).toBe(2000 + gear);

		await playHeist(client, GUILD, () => 0);
		const lines = await heldLines();
		expect(lines).toMatchObject({ "heist-stake": 2000, "heist-stake-back": -2000, "heist-gear": gear });
		expect((lines["gear-used"] ?? 0) + (lines["heist-gear-back"] ?? 0)).toBe(-gear);
		expect(lines["gear-used"]).toBeLessThan(0);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
		expect((await wealthIn(GUILD)).held).toBe(0);
	});

	it("loses the stakes of a failed heist out of held money, since they left the wallets before", async () => {
		await heist();
		await playHeist(client, GUILD, () => 0.999);
		expect(await heldLines()).toEqual({ "heist-stake": 2000, "heist-lost": -2000 });
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("moves a won raid's loot through held money, and loses only what does not divide", async () => {
		await raid();
		await playRaid(client, GUILD, CAROL, () => 0);

		const lines = await heldLines();
		const loot = lines["raid-loot-lost"] ?? 0;
		expect(loot).toBeGreaterThan(0);
		expect(lines["raid-won"]).toBe(-2 * Math.floor((loot + 20_001) / 2));
		expect(lines["pot-left"]).toBe(-((loot + 20_001) % 2));
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
		expect((await wealthIn(GUILD)).held).toBe(0);
	});

	it("loses only the fee on the pot of a raid that failed", async () => {
		await raid();
		await playRaid(client, GUILD, CAROL, () => 0.999);
		const back = Math.floor(20_001 * (1 - BOUNTIES.refundFee));
		expect(await heldLines()).toMatchObject({ "bounty-back": -back, "bounty-fee": back - 20_001 });
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
		expect((await wealthIn(GUILD)).held).toBe(0);
	});

	it("makes new money only for a lottery's starting pool, and loses what a split leaves", async () => {
		await lottery();
		await draw();
		// 50 to start with and three tickets at 101 make 353, which two winners cannot halve.
		expect(await heldLines()).toEqual({
			"lottery-base": 100,
			"lottery-ticket": 303,
			"lottery-prize": -352,
			"lottery-left": -1,
		});
		expect((await getLottery(GUILD))?.prizePool).toBe(50);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("books no new money for a draw nobody entered, and only the difference when the starting pool changed", async () => {
		await lottery();
		await draw();
		const before = await heldLines();
		await draw();
		expect(await heldLines()).toEqual(before);

		await saveLottery(GUILD, { basePrizePool: 20, lastModifiedBy: "1" });
		await draw();
		expect(await heldLines()).toEqual({ ...before, "lottery-base": 70 });
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("ends what is held for somebody whose data is deleted, and pays everybody else back", async () => {
		await heist();
		await buyGear(GUILD, BOB);
		await placeBounty({ guildId: GUILD, posterId: BOB, targetId: CAROL, amount: 5000 });
		await raid().catch(() => undefined);
		await eraseUserData(BOB);
		await restarted();

		expect((await heldLines())["held-closed"]).toBeLessThan(0);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
		await dropBountiesOn(CAROL);
		await restarted();
		expect((await wealthIn(GUILD)).held).toBe(0);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("goes back to its owners when the bot leaves, except the stash, which is nobody's", async () => {
		await heist();
		await raid();
		await addToStash(GUILD, 700, "stash-catch");
		await purgeHeists(GUILD);
		await purgeBounties(GUILD);
		await purgeStash(GUILD);

		expect((await wealthIn(GUILD)).held).toBe(0);
		expect((await heldLines())["held-closed"]).toBe(-700);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
		expect([await walletOf(ALICE), await walletOf(BOB), await walletOf(DAVE)]).toEqual([30_000, 30_000, 50_000]);
	});

	it("starts a new lottery straight after one is deleted, and hides the old one at once", async () => {
		await lottery();
		await deleteLottery(GUILD);
		expect(await getLottery(GUILD)).toBeNull();
		expect(await deleteLottery(GUILD)).toBe(false);
		await lottery();
		expect((await getLottery(GUILD))?.prizePool).toBe(353);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("finishes a deleted lottery that still has the server's place when the next is set up", async () => {
		await lottery();
		await stoppingAt(2, "before", () => deleteLottery(GUILD));
		expect(await getLottery(GUILD)).toBeNull();
		await lottery();
		expect((await getLottery(GUILD))?.prizePool).toBe(353);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});
});

/** What a stop may cost at most: one payout, or one stake, of each flow below. */
const FLOWS: [name: string, most: number, prepare: () => Promise<unknown>, run: () => Promise<unknown>][] = [
	["starting a heist", 1000, () => Promise.resolve(), heist],
	["a heist that is won", 1000, heist, () => playHeist(client, GUILD, () => 0)],
	["a heist that is lost", 0, heist, () => playHeist(client, GUILD, () => 0.999)],
	["a heist called off", 1000, heist, () => refundHeist(GUILD)],
	[
		"a heist with gear",
		1000,
		async () => {
			await heist();
			await buyGear(GUILD, BOB);
		},
		() => playHeist(client, GUILD, () => 0),
	],
	["placing a bounty and starting a raid", 20_001, () => Promise.resolve(), raid],
	["a raid that is won", 60_000, raid, () => playRaid(client, GUILD, CAROL, () => 0)],
	["a raid that is lost", 20_001, raid, () => playRaid(client, GUILD, CAROL, () => 0.999)],
	["ending a bounty", 20_001, raid, () => dropBountiesOn(CAROL)],
	["buying tickets", 202, () => Promise.resolve(), () => lottery()],
	["a draw", 352, () => lottery(), draw],
	["deleting a lottery", 0, () => lottery(), () => deleteLottery(GUILD)],
	[
		"the stash",
		0,
		() => addToStash(GUILD, 40_000, "stash-catch"),
		async () => {
			await takeFromStash(GUILD, 0.25, 25_000, 10_000).then((found) =>
				adjustWallet(GUILD, ALICE, found ?? 0, "stash-found"),
			);
			await purgeStash(GUILD);
		},
	],
	["resetting the server", 0, () => addToStash(GUILD, 900, "stash-catch"), () => resetGuild(GUILD)],
];

describeWithMongo("a stop around any write", () => {
	it.each(FLOWS)(
		"leaves the books of %s matching each kind of wealth, and never pays anything twice",
		async (name, most, prepare, run) => {
			const lost = new Set<number>();
			for (const when of ["before", "after"] as const) {
				for (let at = 1; ; at += 1) {
					await emptied();
					await crowd();
					await prepare();
					const got = await stoppingAt(at, when, run);
					await restarted();

					const { undelivered, ...gaps } = await gapsIn(GUILD);
					expect({ at, when, ...gaps }).toEqual({ at, when, liquid: 0, held: 0, property: 0 });
					// Below nothing would be money paid that never left where it was held.
					expect(undelivered).toBeGreaterThanOrEqual(0);
					const lines = await heldLines();
					for (const source of ["pot-left", "lottery-left", "heist-lost", "bounty-fee", "gear-used"]) {
						expect({ at, when, source, made: Math.max(0, lines[source] ?? 0) }).toEqual({ at, when, source, made: 0 });
					}
					expect(undelivered).toBeLessThanOrEqual(name === "the stash" ? 10_000 : most);
					if (undelivered > 0) lost.add(undelivered);
					if (!got) break;
				}
			}
			// The gap that is still there and tracked: a stop between taking a payout off the record and paying it.
			if (name === "a heist that is won") expect([...lost]).toEqual([1000]);
			if (most === 0 && name !== "the stash") expect([...lost]).toEqual([]);
		},
		120_000,
	);
});

async function emptied(): Promise<void> {
	const used: { deleteMany: (where: object) => PromiseLike<unknown> }[] = [
		Economy,
		Heist,
		Bounty,
		Lottery,
		MangoStashEntry,
		MoneyDay,
		ActivityDay,
	];
	await Promise.all(used.map((records) => records.deleteMany({})));
}

describeWithMongo("many at once", () => {
	const people = Array.from({ length: 12 }, (_, index) => `2000000000000000${String(10 + index)}`);

	it("adds up in each server by itself with every flow, crashes and four writers running together", async () => {
		jest.restoreAllMocks();
		const servers = [GUILD, OTHER];
		for (const guildId of servers) {
			for (const id of people) await fund(id, 60_000, guildId);
			for (const id of people.slice(0, 3)) await adjustBank(guildId, id, 400_000, "staff-added");
		}
		const roll = seeded(11);
		const pick = (): string => people[Math.floor(roll() * people.length)] ?? "";
		const quietly = (work: Promise<unknown>): Promise<unknown> => work.catch(() => undefined);

		const step = async (guildId: string): Promise<void> => {
			const [a, b, amount] = [pick(), pick(), roll()];
			const target = people[Math.floor(roll() * 3)] ?? "";
			const kind = roll();
			if (kind < 0.1) await quietly(beginHeist({ guildId, channelId: CHANNEL, leaderId: a, stake: 300 }));
			else if (kind < 0.3) await quietly(joinHeist(guildId, a));
			else if (kind < 0.35) await quietly(buyGear(guildId, a));
			else if (kind < 0.42) await quietly(playHeist(client, guildId, () => amount));
			else if (kind < 0.45) await quietly(refundHeist(guildId));
			else if (kind < 0.55)
				await quietly(placeBounty({ guildId, posterId: a, targetId: target, amount: BOUNTIES.minAmount + 1 }));
			else if (kind < 0.62) await quietly(beginRaid({ guildId, channelId: CHANNEL, leaderId: a, targetId: target }));
			else if (kind < 0.75) await quietly(joinRaidAs(guildId, target, a));
			else if (kind < 0.8) await quietly(playRaid(client, guildId, target, () => amount));
			else if (kind < 0.85) await quietly(addToStash(guildId, 77, "stash-catch"));
			else
				await quietly(
					sendMoney({ guildId, fromId: a, toId: b, amount: 5, out: "transfer-sent", into: "transfer-received" }),
				);
		};
		const crashes = await withCrashes(0.02, seeded(5), async () => {
			const workers = servers.flatMap((guildId) =>
				Array.from({ length: 6 }, async () => {
					for (let turn = 0; turn < 40; turn += 1) await step(guildId);
				}),
			);
			const writers = Array.from({ length: 4 }, async () => {
				for (let pass = 0; pass < 12; pass += 1) await quietly(writeWaitingTotals());
			});
			await Promise.all([...workers, ...writers]);
		});
		expect(crashes).toBeGreaterThan(20);

		for (const guildId of servers) await quietly(refundHeist(guildId));
		await recoverRaids(client);
		for (let pass = 0; pass < 3; pass += 1) await writeWaitingTotals();
		expect(await leftovers()).toBe(0);
		for (const guildId of servers) {
			const { undelivered, ...gaps } = await gapsIn(guildId);
			expect(gaps).toEqual({ liquid: 0, held: 0, property: 0 });
			expect(undelivered).toBeGreaterThanOrEqual(0);
			const held = await heldLines(guildId);
			expect(held["heist-stake"]).toBeGreaterThan(0);
			expect(held["bounty-posted"]).toBeGreaterThan(0);
		}
	}, 120_000);

	it("holds exactly the stakes of those who got in when a crowd joins and the crew plays at once", async () => {
		for (const id of [ALICE, ...people]) await fund(id, 1000);
		await beginHeist({ guildId: GUILD, channelId: CHANNEL, leaderId: ALICE, stake: 1000 });
		await Promise.all([
			...people.map((id) => joinHeist(GUILD, id)),
			refundHeist(GUILD),
			writeWaitingTotals(),
			refundHeist(GUILD),
		]);
		await restarted();
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
		expect((await wealthIn(GUILD)).liquid).toBe(13_000);
	});

	it("keeps a ticket bought while the draw runs in the next pool", async () => {
		await crowd();
		await lottery();
		await Lottery.updateOne({ guildId: GUILD }, { $set: { nextDrawTime: new Date(0) } }).exec();
		await Promise.all([
			runLotteryDraws(client),
			...Array.from({ length: 8 }, () => buyTickets(GUILD, { id: DAVE, username: "dave" }, 1).catch(() => undefined)),
		]);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("gives the loot back when a raid was finished by somebody else as its bank was opened", async () => {
		await crowd();
		await raid();
		const bank = (await findAccount(GUILD, CAROL))?.bank ?? 0;
		const taking = jest.spyOn(Bounty, "updateOne").mockImplementationOnce((): never => {
			// The first change of a won raid's settling is the loot going onto the record.
			return { exec: () => Promise.resolve({ modifiedCount: 0 }) } as never;
		});
		await playRaid(client, GUILD, CAROL, () => 0);
		taking.mockRestore();

		expect((await booksOf(GUILD)).money["raid-loot-back"]?.amount).toBeGreaterThan(0);
		expect((await findAccount(GUILD, CAROL))?.bank).toBe(bank);
		await recoverRaids(client);
		expect((await findBounty(GUILD, CAROL))?.pot).toBe(20_001);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("does not take a payment that had arrived for an unpaid one when the server is reset", async () => {
		for (const when of ["before", "after"] as const) {
			for (let at = 1; ; at += 1) {
				await emptied();
				await fund(ALICE, 100);
				await fund(BOB, 100);
				const got = await stoppingAt(at, when, () =>
					sendMoney({
						guildId: GUILD,
						fromId: ALICE,
						toId: BOB,
						amount: 40,
						out: "transfer-sent",
						into: "transfer-received",
					}),
				);
				await resetGuild(GUILD);
				await restarted();
				expect({ at, when, ...(await gapsIn(GUILD)) }).toEqual({ at, when, ...NO_GAPS });
				if (!got) break;
			}
		}
	});

	it("lets no heist go while something on it is still to be written", async () => {
		await crowd();
		await heist();
		const going = holdBack("heists", ([where]) => JSON.stringify(where).includes('"crew.0":{"$exists":false}'));
		const refunding = refundHeist(GUILD);
		await going.reached;
		const line = `waiting.${new Date().toISOString().slice(0, 10)}.held.heist-lost`;
		await Heist.updateOne({ guildId: GUILD }, { $set: { [line]: { amount: -5, count: 1 } } }).exec();
		going.release();
		await refunding;
		going.restore();
		expect(await findHeist(GUILD)).toBeNull();
		expect((await heldLines())["heist-lost"]).toBe(-5);
	});

	/** Paying the rest their stake only, or the posters their pot, would pay out again what the first already got. */
	it.each<[string, () => Promise<unknown>]>([
		["is finished after a restart", restarted],
		["ends because the bot leaves", () => purgeBounties(GUILD).then(restarted)],
	])("goes on paying the shares of a won raid that was cut short when it %s", async (_name, finish) => {
		let paid = 0;
		for (let at = 1; paid === 0; at += 1) {
			await emptied();
			await crowd();
			await raid();
			await stoppingAt(at, "after", () => playRaid(client, GUILD, CAROL, () => 0));
			paid = -((await heldLines())["raid-won"] ?? 0);
		}
		await finish();
		const lines = await heldLines();
		expect(lines["raid-won"]).toBe(-2 * paid);
		expect(lines["bounty-back"]).toBeUndefined();
		expect((await wealthIn(GUILD)).held).toBe(0);
		expect(await gapsIn(GUILD)).toMatchObject({ liquid: 0, held: 0, property: 0 });
	});

	it("shares a stash between finders without the books and the stash drifting apart", async () => {
		await addToStash(GUILD, 100_000, "stash-catch");
		await Promise.all([
			...Array.from({ length: 6 }, () => takeFromStash(GUILD, 0.25, 25_000, 10_000)),
			...Array.from({ length: 6 }, () => addToStash(GUILD, 333, "stash-robbed")),
		]);
		expect(totalOf((await booksOf(GUILD)).held)).toBe(await getStash(GUILD));
	});
});
