import { ECONOMY, ECONOMY_COOLDOWNS } from "@config/constants";
import { animatedIcon } from "@core/emoji";
import { adjustWallet, claimDailySlot, getOrCreateAccount } from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { petEffects } from "@lib/economy/petEffects.util";
import { progressNote, recordProgress } from "@lib/economy/questActions.util";
import { prestigeShare } from "@lib/economy/quests.util";
import { cooldownOf, dailyPay } from "@lib/economy/rewards.util";
import { formatDuration, formatMesos, mesosText } from "@lib/format/format.util";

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
	const pet = petEffects(account.pet, now, tuning.petStrength);
	const base = dailyPay(streak, tuning.payRate);
	const lucky = pet === null ? 0 : Math.floor(base * pet.luckyShare);
	const reward = base + lucky + Math.floor(base * prestigeShare(account.prestige));

	// The claim is taken before the money moves, so a second press that read the same day is the one refused.
	if (!(await claimDailySlot(guildId, userId, lastDaily, new Date(now), streak))) {
		return alreadyClaimed(now + wait, now);
	}
	await adjustWallet(guildId, userId, reward);
	const note = progressNote(await recordProgress(guildId, userId, "daily", 1, now));

	return {
		claimed: true,
		reward,
		streak,
		message:
			`${animatedIcon("mesos")} You collected **${mesosText(reward)}** — day **${streak}** of your streak.` +
			(lucky > 0 && pet !== null
				? ` ${pet.species.emoji} Your lucky pet added ${formatMesos(lucky, { bold: true })}.`
				: "") +
			(note === "" ? "" : `\n\n${note}`),
	};
}

export function dailyReady(lastDaily: Date | null, now = Date.now(), wait: number = ECONOMY_COOLDOWNS.daily): boolean {
	return lastDaily === null || now >= lastDaily.getTime() + wait;
}

/** Whether Daily is ready at this server's pace, for the panels that grey the button out. */
export async function dailyReadyIn(guildId: string, lastDaily: Date | null, now = Date.now()): Promise<boolean> {
	return dailyReady(lastDaily, now, cooldownOf("daily", await getTuning(guildId)));
}
