import { DAY_MS, ECONOMY, ECONOMY_COOLDOWNS, type EconomyCooldownKey } from "@config/constants";
import { atPace, atRate, type ServerTuning } from "@testify/shared";

/** The economy's pay and odds as pure rules, shared by the commands and by the simulation that checks them. */

/** A random whole number from `min` to `max`, both included, from a roll in [0, 1). */
export function between(min: number, max: number, roll: number): number {
	return min + Math.floor(roll * (max - min + 1));
}

export function cooldownOf(key: EconomyCooldownKey, tuning: Pick<ServerTuning, "paceRate">): number {
	return atPace(ECONOMY_COOLDOWNS[key], tuning.paceRate);
}

/** Begging pays nothing once wallet plus bank reach the wealth line, so it never out-earns work. */
export function begPay(netWorth: number, roll: number, payRate: number): number {
	if (netWorth >= ECONOMY.begWealthLine) return 0;
	return atRate(between(ECONOMY.begMin, ECONOMY.begMax, roll), payRate);
}

/** One level per ten shifts, up to the cap, and never down. */
export function jobLevelFor(shiftsWorked: number, level: number): number {
	return Math.max(level, Math.min(ECONOMY.jobLevelCap, Math.floor(shiftsWorked / ECONOMY.jobShiftsPerLevel)));
}

/** A shift's pay: the job's base, plus 10% for each level. */
export function shiftPay(base: number, level: number, payRate: number): { base: number; bonus: number; pay: number } {
	const bonus = Math.floor(base * 0.1 * level);
	return { base, bonus, pay: atRate(base + bonus, payRate) };
}

export function dailyPay(streak: number, payRate: number): number {
	return atRate(ECONOMY.dailyBase + streak * ECONOMY.dailyStreakBonus, payRate);
}

/** More people means better odds, capped so even a full crew can lose. */
export function heistChance(crew: number): number {
	return Math.min(ECONOMY.heistChanceCap, ECONOMY.heistBaseChance + crew * ECONOMY.heistChancePerMember);
}

/** What each member's stake becomes on a win, from a roll in [0, 1). */
export function heistMultiplier(roll: number): number {
	return ECONOMY.heistPayMin + roll * (ECONOMY.heistPayMax - ECONOMY.heistPayMin);
}

/** Passive income lands for a day after the owner's last economy command, and an account that never ran one waits. */
export function earnsPassively(lastActive: Date | null | undefined, now: number): boolean {
	return lastActive instanceof Date && now - lastActive.getTime() < ECONOMY.passiveWindowMs;
}

export interface SellBack {
	refund: number;
	/** True while a property bought before the rebalance still sells back for its whole price. */
	full: boolean;
}

/** A house or business sells back for 60% of its price, or all of it in the month after an older one was converted. */
export function sellBack(
	paid: number,
	purchasedAt: Date | null | undefined,
	convertedAt: Date | null | undefined,
	now: number,
): SellBack {
	const boughtBefore =
		purchasedAt instanceof Date && convertedAt instanceof Date && purchasedAt.getTime() < convertedAt.getTime();
	const full = boughtBefore && now < convertedAt.getTime() + ECONOMY.fullSellBackMs;
	return { refund: full ? paid : Math.floor(paid * ECONOMY.sellBackShare), full };
}

export const DAYS_OF_FULL_SELL_BACK = ECONOMY.fullSellBackMs / DAY_MS;
