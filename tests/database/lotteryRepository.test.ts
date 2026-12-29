import { describeWithMongo } from "../helpers/mongo";
import { Lottery } from "@database/models/lottery.schema";
import {
	addEntry,
	claimDueDraw,
	deleteLottery,
	freezeLottery,
	getLottery,
	recordDraw,
	saveLottery,
} from "@database/repositories/lotteryRepository";

const GUILD = "111111111111111111";
const ALICE = "222222222222222222";

async function openLottery(nextDrawTime: Date): Promise<void> {
	await saveLottery(GUILD, {
		entryFee: 10,
		frequency: "daily",
		nextDrawTime,
		announcementChannelId: "333333333333333333",
		lastModifiedBy: ALICE,
	});
}

describeWithMongo("lotteryRepository", () => {
	/** Both entries missed the stack and both pushed, so one person was listed twice. */
	it("keeps one row for somebody entering twice at once, with every ticket and fee", async () => {
		await openLottery(new Date(Date.now() + 60_000));

		await Promise.all([
			addEntry(GUILD, { userId: ALICE, userTag: "alice", tickets: 1 }, 10),
			addEntry(GUILD, { userId: ALICE, userTag: "alice", tickets: 2 }, 20),
		]);

		const lottery = await getLottery(GUILD);
		expect(lottery?.entries.map((entry) => [entry.userId, entry.tickets])).toEqual([[ALICE, 3]]);
		expect(lottery?.prizePool).toBe(30);
	});

	it("keeps its generation while its settings change, and gives the one set up after it another", async () => {
		const generationOf = async (): Promise<string | undefined> => (await getLottery(GUILD))?.generation;
		await openLottery(new Date(Date.now() + 60_000));
		const first = await generationOf();
		expect(first).toEqual(expect.any(String));
		await saveLottery(GUILD, { entryFee: 25, maxWinners: 4, lastModifiedBy: ALICE });
		await freezeLottery(GUILD, true, ALICE);
		expect(await generationOf()).toBe(first);

		await deleteLottery(GUILD);
		await openLottery(new Date(Date.now() + 60_000));
		const second = await generationOf();
		expect(second).toEqual(expect.any(String));
		expect(second).not.toBe(first);
	});

	/** The draw set the entries to none and the pot to its base, so a ticket bought while it ran was paid for and lost. */
	it("keeps a ticket bought while a draw ran, with its fee, for the next draw", async () => {
		const BOB = "444444444444444444";
		await openLottery(new Date(Date.now() - 1_000));
		await addEntry(GUILD, { userId: ALICE, userTag: "alice", tickets: 2 }, 20);
		const drawn = await claimDueDraw();
		if (drawn === null) throw new Error("the draw was not claimed");

		await addEntry(GUILD, { userId: ALICE, userTag: "alice", tickets: 1 }, 10);
		await addEntry(GUILD, { userId: BOB, userTag: "bob", tickets: 3 }, 30);
		await recordDraw(drawn, { drawTime: new Date(), totalPrizePool: drawn.prizePool, totalTickets: 2, winners: [] });

		const after = await getLottery(GUILD);
		expect(after?.entries.map((entry) => [entry.userId, entry.tickets])).toEqual([
			[ALICE, 1],
			[BOB, 3],
		]);
		expect(after?.prizePool).toBe(drawn.basePrizePool + 40);
		expect(after?.history).toHaveLength(1);
	});

	/** It took two writes, and a stop between them left entries with no tickets behind. */
	it("records a draw of a thousand people in one write", async () => {
		await openLottery(new Date(Date.now() - 1_000));
		const entries = Array.from({ length: 1_000 }, (_, index) => ({
			userId: String(500000000000000000n + BigInt(index)),
			userTag: "someone",
			tickets: 2,
			enteredAt: new Date(),
		}));
		await Lottery.updateOne({ guildId: GUILD }, { $set: { entries, prizePool: 20_000 } });
		const drawn = await claimDueDraw();
		if (drawn === null) throw new Error("the draw was not claimed");

		const writes = jest.spyOn(Lottery, "findOneAndUpdate");
		await recordDraw(drawn, { drawTime: new Date(), totalPrizePool: 20_000, totalTickets: 2_000, winners: [] });
		expect(writes).toHaveBeenCalledTimes(1);
		writes.mockRestore();

		const after = await getLottery(GUILD);
		expect(after?.entries).toEqual([]);
		expect(after?.prizePool).toBe(drawn.basePrizePool);
		expect(after?.history[0]?.drawTime).toBeInstanceOf(Date);
	});

	it("freezes the lottery that is there, and creates none where it has been deleted", async () => {
		expect(await freezeLottery(GUILD, true, ALICE)).toBe(false);
		expect(await getLottery(GUILD)).toBeNull();

		await openLottery(new Date(Date.now() + 60_000));
		expect(await freezeLottery(GUILD, true, ALICE)).toBe(true);
		expect((await getLottery(GUILD))?.isFrozen).toBe(true);
	});

	it("claims a due draw once, and answers with the next draw time", async () => {
		const due = new Date(Date.now() - 1_000);
		await openLottery(due);

		const [first, second] = await Promise.all([claimDueDraw(), claimDueDraw()]);
		const claimed = [first, second].filter((draw) => draw !== null);

		expect(claimed).toHaveLength(1);
		expect(claimed[0]?.nextDrawTime.getTime()).toBeGreaterThan(Date.now());
	});

	/** Saving the settings again put the pot back to its base, so the fees already paid into it vanished. */
	it("starts a new lottery at its base and keeps a running one's pot through a change of settings", async () => {
		await saveLottery(GUILD, {
			entryFee: 10,
			basePrizePool: 100,
			frequency: "daily",
			nextDrawTime: new Date(Date.now() + 60_000),
			announcementChannelId: "333333333333333333",
			lastModifiedBy: ALICE,
		});
		await addEntry(GUILD, { userId: ALICE, userTag: "alice", tickets: 3 }, 30);
		await saveLottery(GUILD, { basePrizePool: 500, lastModifiedBy: ALICE });

		expect((await getLottery(GUILD))?.prizePool).toBe(130);
	});
});
