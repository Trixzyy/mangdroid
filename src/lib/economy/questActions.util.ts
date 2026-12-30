import { QUESTS } from "@config/constants";
import { animatedIcon, icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { type EconomyAccount } from "@database/models/economy.schema";
import {
	claimQuestBonus,
	claimQuestReward,
	getOrCreateAccount,
	lookAtAccount,
	grantAchievement,
	prestigeAccount,
	recordDeed,
	startQuestDay,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { countsForGoal } from "@lib/economy/goal.util";
import { countTrip } from "@lib/economy/goalActions.util";
import {
	type Achievement,
	type Deed,
	dueAchievements,
	findQuest,
	justFinished,
	netWorthOf,
	pickQuests,
	prestigeCost,
	questPay,
	type Quest,
	questDay,
} from "@lib/economy/quests.util";
import { formatMesos } from "@lib/format/format.util";
import { atRate } from "@testify/shared";

export interface ProgressNews {
	finished: Quest[];
	achievements: Achievement[];
	questRate: number;
	/** The member's prestige, which raises what a quest pays. */
	prestige: number;
	/** The size of the server's weekly goal, when this was the trip that reached it. */
	goalReached?: number;
}

const NOTHING: ProgressNews = { finished: [], achievements: [], questRate: 100, prestige: 0 };

const seedOf = (guildId: string, userId: string, day: string): string => `${guildId}:${userId}:${day}`;

/** Records and pays every achievement the record has reached, answering the ones this call recorded. */
async function award(account: EconomyAccount, questRate: number, now: number): Promise<Achievement[]> {
	const granted: Achievement[] = [];
	for (const entry of dueAchievements(account)) {
		const paid = await grantAchievement(
			account.guildId,
			account.userId,
			entry.id,
			atRate(entry.reward, questRate),
			new Date(now),
		);
		if (paid) granted.push(entry);
	}
	return granted;
}

/** Counts a task towards today's quests and the achievements; nothing at all for somebody with no account. */
export async function recordProgress(
	guildId: string,
	userId: string,
	deed: Deed,
	amount = 1,
	now = Date.now(),
): Promise<ProgressNews> {
	if (amount <= 0) return NOTHING;
	const day = questDay(now);
	const account = await recordDeed(guildId, userId, deed, amount, day, (stored) =>
		pickQuests(seedOf(guildId, userId, day), stored),
	);
	if (!account) return NOTHING;
	const { questRate } = await getTuning(guildId);
	const goalReached = countsForGoal(deed) ? await countTrip(guildId, userId, now) : null;
	return {
		finished: justFinished(account, day, deed, amount),
		achievements: await award(account, questRate, now),
		questRate,
		prestige: account.prestige ?? 0,
		...(goalReached === null ? {} : { goalReached }),
	};
}

/** One line for a command's reply, or nothing when the task finished no quest and reached no achievement. */
export function progressNote(news: ProgressNews): string {
	const lines = [
		...news.finished.map(
			(quest) =>
				`${icon("clipboard")} Quest done: **${quest.text}**. Claim ${formatMesos(questPay(quest.reward, news.questRate, news.prestige), { bold: true })} with \`/quests\`.`,
		),
		...news.achievements.map(
			(entry) =>
				`${animatedIcon("trophy")} Achievement: **${entry.name}**` +
				(entry.reward > 0 ? ` (+${formatMesos(atRate(entry.reward, news.questRate))})` : "") +
				".",
		),
	];
	return lines.join("\n");
}

/** The account with today's quests in place and every achievement it has reached paid, for the quests panel. */
export async function openQuests(
	guildId: string,
	userId: string,
	now = Date.now(),
): Promise<{ account: EconomyAccount; granted: Achievement[] }> {
	const day = questDay(now);
	const look = await lookAtAccount(guildId, userId);
	if (!look.opened) {
		// Picked the same way as they will be stored, so the first task counts towards what is shown here.
		const ids = pickQuests(seedOf(guildId, userId, day), look);
		const today = look.quests?.day === day ? look.quests : { day, ids, progress: {}, claimed: [], bonus: false };
		return { account: { ...look, quests: today }, granted: [] };
	}

	let account: EconomyAccount = look;
	if (account.quests?.day !== day) {
		await startQuestDay(guildId, userId, day, pickQuests(seedOf(guildId, userId, day), account));
		account = await getOrCreateAccount(guildId, userId);
	}
	const { questRate } = await getTuning(guildId);
	const granted = await award(account, questRate, now);
	if (granted.length > 0) account = await getOrCreateAccount(guildId, userId);
	return { account, granted };
}

export interface ClaimResult {
	reward: number;
	bonus: number;
	/** Achievements the claim reached, such as the 25th quest. */
	granted: Achievement[];
}

/** Pays one of today's finished quests, and the bonus when it is the last of them. */
export async function claimQuest(
	guildId: string,
	userId: string,
	questId: string,
	now = Date.now(),
): Promise<ClaimResult> {
	const quest = findQuest(questId);
	if (!quest) throw new UserFacingError("That quest is not offered any more.");
	const day = questDay(now);
	const { questRate } = await getTuning(guildId);
	const { prestige } = await lookAtAccount(guildId, userId);
	const reward = questPay(quest.reward, questRate, prestige);
	const paid = await claimQuestReward(guildId, userId, {
		day,
		id: quest.id,
		deed: quest.deed,
		target: quest.target,
		reward,
	});
	if (!paid) throw new UserFacingError("That quest is not finished, has been claimed, or was yesterday's.");

	const account = await getOrCreateAccount(guildId, userId);
	const bonusAmount = questPay(QUESTS.allDoneBonus, questRate, account.prestige);
	const size = account.quests?.ids.length ?? 0;
	const bonus = size > 0 && (await claimQuestBonus(guildId, userId, day, size, bonusAmount)) ? bonusAmount : 0;
	const granted = await award(account, questRate, now);
	return { reward, bonus, granted };
}

/** Trades money and properties for the next prestige; refuses when it is not affordable or already taken. */
export async function takePrestige(guildId: string, userId: string, level: number, now = Date.now()): Promise<number> {
	if (level >= QUESTS.prestigeMax) throw new UserFacingError("You have reached the highest prestige there is.");
	const account = await getOrCreateAccount(guildId, userId);
	const cost = prestigeCost(level);
	if ((account.prestige ?? 0) !== level) throw new UserFacingError("You have already taken that prestige.");
	if (netWorthOf(account) < cost) {
		throw new UserFacingError(
			`Prestige needs a net worth of ${formatMesos(cost, { bold: true })}. You have ${formatMesos(netWorthOf(account), { bold: true })}.`,
		);
	}
	const tuning = await getTuning(guildId);
	if (!(await prestigeAccount(guildId, userId, level, cost, tuning.startingWallet))) {
		throw new UserFacingError("Your balance changed before the prestige went through. Nothing was taken.");
	}
	await award(await getOrCreateAccount(guildId, userId), tuning.questRate, now);
	return level + 1;
}
