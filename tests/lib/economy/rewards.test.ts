import { DAY_MS, ECONOMY, ECONOMY_COOLDOWNS } from "@config/constants";
import {
	begPay,
	between,
	cooldownOf,
	dailyPay,
	earnsPassively,
	heistChance,
	heistMultiplier,
	jobLevelFor,
	sellBack,
	shiftPay,
} from "@lib/economy/rewards.util";

const NOW = Date.UTC(2026, 11, 7, 12);

describe("the economy's rules", () => {
	it("rolls a whole number between both ends, included", () => {
		expect([between(10, 100, 0), between(10, 100, 0.999_999)]).toEqual([10, 100]);
	});

	it("scales a cooldown with the server's pace", () => {
		expect(cooldownOf("work", { paceRate: 50 })).toBe(ECONOMY_COOLDOWNS.work / 2);
		expect(cooldownOf("beg", { paceRate: 100 })).toBe(ECONOMY_COOLDOWNS.beg);
	});

	/** Begging out-earned work for anybody rich enough to spam it, which is the gap the wealth line closes. */
	it("pays nothing for begging at or past the wealth line, and at the server's rate below it", () => {
		expect(begPay(ECONOMY.begWealthLine, 0.5, 100)).toBe(0);
		expect(begPay(0, 0, 200)).toBe(ECONOMY.begMin * 2);
	});

	it("raises a job level every ten shifts, up to the cap, and never lowers it", () => {
		expect([jobLevelFor(9, 0), jobLevelFor(10, 0), jobLevelFor(500, 0), jobLevelFor(0, 4)]).toEqual([
			0,
			1,
			ECONOMY.jobLevelCap,
			4,
		]);
	});

	it("adds 10% of a shift's base pay per level, before the server's rate", () => {
		expect(shiftPay(1_000, 3, 100)).toEqual({ base: 1_000, bonus: 300, pay: 1_300 });
		expect(shiftPay(1_000, 0, 50).pay).toBe(500);
	});

	it("grows the daily with the streak", () => {
		expect(dailyPay(2, 100)).toBe(ECONOMY.dailyBase + 2 * ECONOMY.dailyStreakBonus);
	});

	/** A heist was close to free money; a full crew now still loses about a third of the time. */
	it("improves heist odds with each member, capped below a sure thing", () => {
		expect(heistChance(2)).toBeCloseTo(ECONOMY.heistBaseChance + 2 * ECONOMY.heistChancePerMember);
		expect(heistChance(50)).toBe(ECONOMY.heistChanceCap);
		expect(ECONOMY.heistChanceCap).toBeLessThan(1);
		expect([heistMultiplier(0), heistMultiplier(1)]).toEqual([ECONOMY.heistPayMin, ECONOMY.heistPayMax]);
	});

	it("earns passively only within a day of the last economy command, and never for somebody who never ran one", () => {
		expect(earnsPassively(new Date(NOW - DAY_MS + 1), NOW)).toBe(true);
		expect(earnsPassively(new Date(NOW - DAY_MS), NOW)).toBe(false);
		expect(earnsPassively(null, NOW)).toBe(false);
	});

	/** A property bought at the old prices is not sold back at the new share while its owner is still catching up. */
	it("sells back at 60%, or whole for a month when it was bought before the account was converted", () => {
		const converted = new Date(NOW - 5 * DAY_MS);
		const before = new Date(NOW - 10 * DAY_MS);

		expect(sellBack(1_000, before, converted, NOW)).toEqual({ refund: 1_000, full: true });
		expect(sellBack(1_000, before, converted, converted.getTime() + 31 * DAY_MS)).toEqual({ refund: 600, full: false });
		expect(sellBack(1_000, new Date(NOW), converted, NOW)).toEqual({ refund: 600, full: false });
		expect(sellBack(1_000, null, null, NOW).refund).toBe(600);
	});
});
