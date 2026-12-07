import { ECONOMY, ECONOMY_COOLDOWNS } from "@config/constants";
import {
	adjustWallet,
	claimDailySlot,
	getOrCreateAccount,
	removeInventoryItem,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { cooldownOf, dailyPay } from "@lib/economy/rewards.util";
import { findShopItem } from "@lib/economy/shop.util";
import { formatDuration, formatNumber } from "@lib/format/format.util";

/** Economy actions that more than one surface performs. */

interface DailyResult {
	claimed: boolean;
	/** Ready-to-show sentence, whether it succeeded or not. */
	message: string;
	reward?: number;
	streak?: number;
}

const alreadyClaimed = (readyAt: number, now: number): DailyResult => ({
	claimed: false,
	message: `You have already claimed today. Come back in **${formatDuration(readyAt - now)}**.`,
});

export async function claimDaily(guildId: string, userId: string, now = Date.now()): Promise<DailyResult> {
	const account = await getOrCreateAccount(guildId, userId);
	const tuning = await getTuning(guildId);
	const wait = cooldownOf("daily", tuning);
	const lastDaily = account.lastDaily ?? null;

	if (lastDaily !== null && now < lastDaily.getTime() + wait) {
		return alreadyClaimed(lastDaily.getTime() + wait, now);
	}

	// A gap of more than two days breaks the streak.
	const continues = lastDaily !== null && now - lastDaily.getTime() < wait * 2;
	const streak = continues ? Math.min(account.dailyStreak + 1, ECONOMY.dailyStreakCap) : 1;
	const reward = dailyPay(streak, tuning.payRate);

	// The claim is taken before the money moves, so a second press that read the same day is the one refused.
	if (!(await claimDailySlot(guildId, userId, lastDaily, new Date(now), streak))) {
		return alreadyClaimed(now + wait, now);
	}
	await adjustWallet(guildId, userId, reward);

	return {
		claimed: true,
		reward,
		streak,
		message: `You collected **${formatNumber(reward)}** — day **${streak}** of your streak.`,
	};
}

export function dailyReady(lastDaily: Date | null, now = Date.now(), wait: number = ECONOMY_COOLDOWNS.daily): boolean {
	return lastDaily === null || now >= lastDaily.getTime() + wait;
}

/** Whether Daily is ready at this server's pace, for the panels that grey the button out. */
export async function dailyReadyIn(guildId: string, lastDaily: Date | null, now = Date.now()): Promise<boolean> {
	return dailyReady(lastDaily, now, cooldownOf("daily", await getTuning(guildId)));
}

export const USE_OUTCOMES: Record<string, { verb: string; min: number; max: number }> = {
	fishing_rod: { verb: "You cast a line and reeled in a decent haul", min: 100, max: 900 },
	hunting_rifle: { verb: "You went hunting and came back with something worth selling", min: 250, max: 1_800 },
};

interface UseResult {
	used: boolean;
	message: string;
	reward?: number;
}

/** Consumes one of an item and pays out, for the Use button on each inventory row. */
export async function useItem(
	guildId: string,
	userId: string,
	itemId: string,
	roll: (min: number, max: number) => number,
): Promise<UseResult> {
	const definition = findShopItem(itemId);
	if (!definition) return { used: false, message: `There is no item with the id \`${itemId}\`.` };
	if (!definition.usable) return { used: false, message: `${definition.name} is not something you can use.` };

	// Removing first means a failed decrement cannot still pay out.
	const consumed = await removeInventoryItem(guildId, userId, itemId, 1);
	if (!consumed) return { used: false, message: `You do not own a ${definition.name}.` };

	const outcome = USE_OUTCOMES[itemId];
	const reward = outcome && outcome.max > 0 ? roll(outcome.min, outcome.max) : 0;
	if (reward > 0) await adjustWallet(guildId, userId, reward);

	return {
		used: true,
		reward,
		message:
			outcome && reward > 0
				? `${definition.emoji} ${outcome.verb} — **${formatNumber(reward)}**.`
				: `${definition.emoji} ${definition.useDescription ?? "Nothing much happened."}`,
	};
}
