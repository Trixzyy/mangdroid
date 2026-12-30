import { QUESTS } from "@config/constants";
import { animatedIcon, icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { type EconomyAccount } from "@database/models/economy.schema";
import {
	claimQuestBonus,
	claimQuestReward,
	getOrCreateAccount,
	grantFirstStep,
	lookAtAccount,
	grantAchievement,
	prestigeAccount,
	recordDeed,
	startQuestDay,
	swapQuest,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { type ContractNews, contributeTo } from "@lib/economy/contractActions.util";
import { facilityLevel, swapsLeft } from "@lib/economy/facilities.util";
import { dueSteps, type FirstStep, nextStep, stepsNote } from "@lib/economy/firstSteps.util";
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
	questStates,
	replacementFor,
} from "@lib/economy/quests.util";
import { findItem } from "@lib/economy/shop.util";
import { askerOf } from "@lib/economy/townsfolk.util";
import { formatMesos } from "@lib/format/format.util";
import { atRate } from "@testify/shared";

export interface ProgressNews {
	finished: Quest[];
	achievements: Achievement[];
	/** First steps this finished, and the one that comes after them. */
	steps: FirstStep[];
	nextStep?: FirstStep;
	questRate: number;
	/** The member's prestige, which raises what a quest pays. */
	prestige: number;
	/** The size of the server's weekly goal, when this was the trip that reached it. */
	goalReached?: number;
	/** What it did for the town contract, if it asks for this. */
	contract?: ContractNews;
}

const NOTHING: ProgressNews = { finished: [], achievements: [], steps: [], questRate: 100, prestige: 0 };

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

/** Pays every first step the record has reached, answering the ones this call paid and the one that comes next. */
async function takeSteps(
	account: EconomyAccount,
	questRate: number,
): Promise<Pick<ProgressNews, "steps" | "nextStep">> {
	const steps: FirstStep[] = [];
	for (const step of dueSteps(account)) {
		const { reward } = step;
		const item = "itemId" in reward ? findItem(reward.itemId) : undefined;
		const given = await grantFirstStep(account.guildId, account.userId, step.id, {
			...("mesos" in reward ? { mesos: atRate(reward.mesos, questRate) } : {}),
			...("bait" in reward ? { bait: reward.bait } : {}),
			...(item === undefined ? {} : { item: { itemId: item.id, name: item.name, emoji: item.emoji } }),
		});
		if (given) steps.push(step);
	}
	const next = nextStep([...(account.firstSteps ?? []), ...steps.map((step) => step.id)]);
	return { steps, ...(next === undefined ? {} : { nextStep: next }) };
}

/** For what is not a counted task, such as taking a job: pays the first steps it reached and says so. */
export async function firstStepsNote(guildId: string, userId: string): Promise<string> {
	const account = await getOrCreateAccount(guildId, userId);
	const { questRate } = await getTuning(guildId);
	const taken = await takeSteps(account, questRate);
	return stepsNote(taken.steps, taken.nextStep, questRate).join("\n");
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
	const contract = await contributeTo(account, deed, now);
	return {
		finished: justFinished(account, day, deed, amount),
		achievements: await award(account, questRate, now),
		...(await takeSteps(account, questRate)),
		questRate,
		prestige: account.prestige ?? 0,
		...(goalReached === null ? {} : { goalReached }),
		...(contract === null ? {} : { contract }),
	};
}

const forWhom = (quest: Quest): string => {
	const asked = askerOf(quest, questDay(Date.now()));
	return asked === undefined ? "" : ` for ${asked.name.replace(/^A /, "a ")}`;
};

/** One line for a command's reply, or nothing when the task finished no quest and reached no achievement. */
export function progressNote(news: ProgressNews): string {
	const lines = [
		...news.finished.map(
			(quest) =>
				`${icon("clipboard")} Quest done${forWhom(quest)}: **${quest.text}**. Claim ${formatMesos(questPay(quest.reward, news.questRate, news.prestige), { bold: true })} with \`/quests\`.`,
		),
		...news.achievements.map(
			(entry) =>
				`${animatedIcon("trophy")} Achievement: **${entry.name}**` +
				(entry.reward > 0 ? ` (+${formatMesos(atRate(entry.reward, news.questRate))})` : "") +
				".",
		),
		...stepsNote(news.steps, news.nextStep, news.questRate),
		...(news.contract === undefined ? [] : [news.contract.line]),
	];
	return lines.join("\n");
}

/** The account with today's quests in place and every achievement it has reached paid, for the quests panel. */
export async function openQuests(
	guildId: string,
	userId: string,
	now = Date.now(),
): Promise<{ account: EconomyAccount; granted: Achievement[]; steps: string }> {
	const day = questDay(now);
	const look = await lookAtAccount(guildId, userId);
	if (!look.opened) {
		// Picked the same way as they will be stored, so the first task counts towards what is shown here.
		const ids = pickQuests(seedOf(guildId, userId, day), look);
		const today = look.quests?.day === day ? look.quests : { day, ids, progress: {}, claimed: [], bonus: false };
		return { account: { ...look, quests: today }, granted: [], steps: "" };
	}

	let account: EconomyAccount = look;
	if (account.quests?.day !== day) {
		await startQuestDay(guildId, userId, day, pickQuests(seedOf(guildId, userId, day), account));
		account = await getOrCreateAccount(guildId, userId);
	}
	const { questRate } = await getTuning(guildId);
	const granted = await award(account, questRate, now);
	const taken = await takeSteps(account, questRate);
	if (granted.length > 0 || taken.steps.length > 0) account = await getOrCreateAccount(guildId, userId);
	return { account, granted, steps: stepsNote(taken.steps, taken.nextStep, questRate).join("\n") };
}

export interface ClaimResult {
	reward: number;
	bonus: number;
	/** Achievements the claim reached, such as the 25th quest. */
	granted: Achievement[];
	contract?: ContractNews;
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
	const contract = await contributeTo(account, "quest", now);
	return { reward, bonus, granted, ...(contract === null ? {} : { contract }) };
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

/** Swaps one of today's quests for another, for the owner of a Tech Company with a Quest desk. */
export async function swapToday(guildId: string, userId: string, questId: string, now = Date.now()): Promise<Quest> {
	const day = questDay(now);
	const account = await lookAtAccount(guildId, userId);
	const state = questStates(account, day).find(({ quest }) => quest.id === questId);
	if (state === undefined) throw new UserFacingError("That quest is no longer one of today's.");
	if (state.progress > 0 || state.claimed)
		throw new UserFacingError("You have already started that quest, so it stays.");
	if (swapsLeft(account, day) === 0) throw new UserFacingError("You have no swaps left today.");

	const into = replacementFor(seedOf(guildId, userId, day), account, questId);
	if (into === undefined) throw new UserFacingError("There is no other quest left for you today.");
	const read = {
		day,
		ids: account.quests?.ids ?? [],
		swapped: account.quests?.swapped?.length ?? 0,
		facility: facilityLevel(account.businesses, "tech_company"),
	};
	if (!(await swapQuest(guildId, userId, read, state.quest, into))) {
		throw new UserFacingError("Your quests have just changed. Have another look.");
	}
	return into;
}
