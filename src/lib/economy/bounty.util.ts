// The pure rules behind bounties and raids; no database, no Discord.
import { BOUNTIES } from "@config/constants";
import { type EconomyAccount } from "@database/models/economy.schema";
import { type ServerTuning } from "@testify/shared";

/** Why bounties cannot be used in a server right now, or null when they can. */
/** What decides whether somebody is rich enough to have a bounty on them. Businesses are left out, unlike for prestige. */
export function targetWorthOf(account: Pick<EconomyAccount, "wallet" | "bank" | "house">): number {
	return account.wallet + account.bank + (account.house?.value ?? 0);
}

export function bountiesRefusal(tuning: Pick<ServerTuning, "robbing" | "bounties">): string | null {
	if (!tuning.bounties) return "Bounties are turned off in this server.";
	if (!tuning.robbing) return "Robbing is turned off in this server, so bounties are too.";
	return null;
}

/** The crew's chance: a base, points per member and their pets, less the target's guard, held below a sure thing. */
export function raidChance(crewSize: number, petBonuses: readonly number[], guardShare: number): number {
	const pets = petBonuses.reduce((sum, bonus) => sum + bonus, 0);
	const chance = BOUNTIES.baseChance + BOUNTIES.perMember * crewSize + pets - guardShare * BOUNTIES.guardOddsPerShare;
	return Math.max(0, Math.min(BOUNTIES.chanceCap, chance));
}

/** What a winning crew takes of a target's bank and wallet: a rolled share, never more than a few times the pot. */
export function raidTake(money: number, pot: number, roll: number): number {
	if (money <= 0) return 0;
	const share = BOUNTIES.takeMin + Math.min(1, Math.max(0, roll)) * (BOUNTIES.takeMax - BOUNTIES.takeMin);
	return Math.max(0, Math.min(Math.floor(money * share), pot * BOUNTIES.takeCap));
}

/** The most a raid can bring in on top of the pot, which says nothing about what the target has. */
export function mostLoot(pot: number): number {
	return pot * BOUNTIES.takeCap;
}

/** What a raider puts at risk: a share of their wallet, never less than the minimum. */
export function raidStake(wallet: number): number {
	return Math.max(BOUNTIES.minStake, Math.floor(wallet * BOUNTIES.stakeShare));
}

/** What a poster gets back when a raid fails, after the fee that leaves the economy. */
export function afterFee(amount: number): number {
	return Math.floor(amount * (1 - BOUNTIES.refundFee));
}

/** An equal share each of what a winning crew carries off; the remainder from rounding goes nowhere. */
export function shareEach(total: number, crewSize: number): number {
	return crewSize > 0 ? Math.floor(total / crewSize) : 0;
}

/** When a member can next be raided. */
export function raidableAt(lastRaidAt: Date | null): number {
	return lastRaidAt === null ? 0 : lastRaidAt.getTime() + BOUNTIES.raidEveryMs;
}
