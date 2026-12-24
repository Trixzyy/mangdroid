import { describeWithMongo } from "../../helpers/mongo";
import { Economy } from "@database/models/economy.schema";
import { Lottery, type LotteryRecord } from "@database/models/lottery.schema";
import { buyTickets, lotteryCard } from "@lib/economy/lotteryCard.util";

const GUILD = "900000000000000001";
const ALICE = { id: "100000000000000001", username: "alice" };

function lottery(overrides: Partial<LotteryRecord> = {}): LotteryRecord {
	return {
		guildId: GUILD,
		isActive: true,
		isFrozen: false,
		entryFee: 250,
		prizePool: 5_000,
		basePrizePool: 0,
		maxWinners: 1,
		frequency: "weekly",
		nextDrawTime: new Date(Date.now() + 86_400_000),
		announcementChannelId: "400000000000000001",
		entries: [],
		createdBy: "1",
		lastModifiedBy: "1",
		...overrides,
	} as LotteryRecord;
}

describe("lotteryCard", () => {
	const drawn = (overrides: Partial<LotteryRecord> = {}): string =>
		JSON.stringify(lotteryCard(lottery(overrides), ALICE.id));

	it("leads with the pot and offers one ticket or ten at their price", () => {
		expect(drawn()).toContain("**5,000** mesos to win");
		expect(drawn()).toContain("Buy 1 for 250");
		expect(drawn()).toContain("Buy 10 for 2,500");
		expect(drawn()).toContain(`lottery:buy:250:${ALICE.id}:10`);
	});

	it("says how many tickets the reader holds only when they hold some", () => {
		const entries = [{ userId: ALICE.id, userTag: "alice", tickets: 4, entryTime: new Date() }];
		expect(drawn({ entries } as never)).toContain(`<@${ALICE.id}> holds **4 tickets**`);
		expect(drawn()).not.toContain("holds");
	});

	it("writes a big lottery's numbers so they can be read", () => {
		const entries = [
			{ userId: ALICE.id, userTag: "alice", tickets: 1_250_000, entryTime: new Date() },
			{ userId: "2", userTag: "bob", tickets: 1, entryTime: new Date() },
		];
		expect(drawn({ entries } as never)).toContain("**Sold** 1,250,001");
		expect(drawn({ entries } as never)).toContain("**1,250,000 tickets**");
	});

	it("sells nothing while the lottery is frozen or stopped", () => {
		expect(drawn({ isFrozen: true })).toContain("Frozen");
		expect(drawn({ isFrozen: true })).not.toContain("Buy 1");
		expect(drawn({ isActive: false })).toContain("not running");
		expect(drawn({ isActive: false })).not.toContain("Buy 1");
	});
});

describeWithMongo("buyTickets", () => {
	const walletOf = async (): Promise<number | undefined> =>
		(await Economy.findOne({ guildId: GUILD, userId: ALICE.id }).lean())?.wallet;

	beforeEach(async () => {
		await Lottery.create(lottery());
		await Economy.create({ guildId: GUILD, userId: ALICE.id, wallet: 1_000 });
	});

	it("takes the price and counts the ticket", async () => {
		expect(await buyTickets(GUILD, ALICE, 1, 250)).toContain("1 ticket for **250** mesos");
		expect(await walletOf()).toBe(750);
		expect((await Lottery.findOne({ guildId: GUILD }).lean())?.prizePool).toBe(5_250);
	});

	/** A message stays in the channel, so its button can outlive the price written on it. */
	it("takes nothing when the price has changed since the button was drawn", async () => {
		await expect(buyTickets(GUILD, ALICE, 1, 100)).rejects.toThrow(/is now/);
		expect(await walletOf()).toBe(1_000);
	});

	it("takes nothing while frozen, or from a wallet that cannot pay", async () => {
		await expect(buyTickets(GUILD, ALICE, 100)).rejects.toThrow();
		await Lottery.updateOne({ guildId: GUILD }, { isFrozen: true });
		await expect(buyTickets(GUILD, ALICE, 1)).rejects.toThrow(/frozen/);
		expect(await walletOf()).toBe(1_000);
	});
});
