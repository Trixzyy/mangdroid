import { lotteryRefusal, normaliseLottery, normaliseTreasure, treasureRefusal } from "@lib/economy";
import { LOTTERY_LIMITS, TREASURE_LIMITS } from "@testify/shared";

const pot = { ...normaliseLottery(null), basePrizePool: LOTTERY_LIMITS.openBasePool, frequency: "daily" as const };
const drops = { ...normaliseTreasure(null), maxAmount: TREASURE_LIMITS.openAmount };
const big = { ...pot, basePrizePool: pot.basePrizePool + 1 };
const rich = { ...drops, maxAmount: drops.maxAmount + 1 };

describe("a lottery's starting pot", () => {
	it("asks Administrator only above the open limit", () => {
		expect(lotteryRefusal(normaliseLottery(null), pot, false)).toBeNull();
		expect(lotteryRefusal(pot, big, false)).toMatch(/Administrator/);
		expect(lotteryRefusal(pot, big, true)).toBeNull();
	});

	/** An administrator set it, so a manager who changes the ticket price must not be made to lower it. */
	it("leaves a manager everything about a large one but its size and its pace", () => {
		expect(lotteryRefusal(big, big, false)).toBeNull();
		expect(lotteryRefusal(big, { ...big, frequency: "weekly" }, false)).toBeNull();
		expect(lotteryRefusal(big, { ...big, frequency: "hourly" }, false)).toMatch(/Administrator/);
	});
});

describe("a treasure drop", () => {
	it("asks Administrator only above the open limit", () => {
		expect(treasureRefusal(normaliseTreasure(null), drops, false)).toBeNull();
		expect(treasureRefusal(drops, rich, false)).toMatch(/Administrator/);
		expect(treasureRefusal(drops, rich, true)).toBeNull();
	});

	it("leaves a manager everything about large ones but their size and their pace", () => {
		expect(treasureRefusal(rich, { ...rich, enabled: true, maxMessages: rich.maxMessages + 1 }, false)).toBeNull();
		for (const change of [
			{ minAmount: rich.minAmount + 1 },
			{ minMessages: rich.minMessages - 1 },
			{ maxMessages: rich.maxMessages - 1 },
			{ cooldownMs: rich.cooldownMs - 1 },
		]) {
			expect(treasureRefusal(rich, { ...rich, ...change }, false)).toMatch(/Administrator/);
		}
	});
});
