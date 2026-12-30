import { STARTER_ROD_USES } from "@config/constants";
import { icon } from "@core/emoji";
import { type EconomyAccount } from "@database/models/economy.schema";
import { findItem, JOBS } from "@lib/economy/shop.util";
import { formatMesos } from "@lib/format/format.util";
import { atRate } from "@testify/shared";

/** Eight small goals for somebody new, each paid once and none of them able to run out. */

export type StepReward = { mesos: number } | { itemId: "starter_rod" | "padlock" } | { bait: number };

type StepSource = Pick<EconomyAccount, "lastDaily" | "worked" | "job" | "deeds" | "bank">;

export interface FirstStep {
	id: string;
	text: string;
	/** What to use, in the words somebody would type. */
	how: string;
	reward: StepReward;
	reached: (account: StepSource) => boolean;
}

const CASTS = 5;
const SAVINGS = 1_000;
const CAREER_SHIFTS = 10;

const deeds = (account: StepSource, deed: string): number => account.deeds?.[deed] ?? 0;
const jobOf = (account: StepSource) => JOBS.find((job) => job.name === account.job);

export const FIRST_STEPS: readonly FirstStep[] = [
	{
		id: "daily",
		text: "Claim your daily",
		how: "`/daily`",
		reward: { mesos: 100 },
		reached: (account) => (account.lastDaily ?? null) !== null,
	},
	{
		id: "shift",
		text: "Work a shift",
		how: "`/work`",
		reward: { mesos: 100 },
		reached: (account) => account.worked >= 1,
	},
	{
		id: "job",
		text: "Take a job",
		how: "`/shop section:jobs`",
		reward: { itemId: "starter_rod" },
		reached: (account) => jobOf(account) !== undefined,
	},
	{
		id: "fish",
		text: `Go fishing ${String(CASTS)} times`,
		how: "`/gather fish`",
		reward: { bait: 3 },
		reached: (account) => deeds(account, "fish") >= CASTS,
	},
	{
		id: "sell",
		text: "Sell what you caught",
		how: "`/gather bag`",
		reward: { mesos: 150 },
		reached: (account) => deeds(account, "sell") >= 1,
	},
	{
		id: "quest",
		text: "Finish and claim a daily quest",
		how: "`/quests`",
		reward: { itemId: "padlock" },
		reached: (account) => deeds(account, "quest") >= 1,
	},
	{
		id: "bank",
		text: `Have ${SAVINGS.toLocaleString("en-GB")} mesos in the bank`,
		how: "`/bank deposit`",
		reward: { mesos: 150 },
		reached: (account) => account.bank >= SAVINGS,
	},
	{
		id: "career",
		text: `Work ${String(CAREER_SHIFTS)} shifts, then take a job that asks for something`,
		how: "`/shop section:jobs`",
		reward: { mesos: 500 },
		reached: (account) => {
			const job = jobOf(account);
			return (
				account.worked >= CAREER_SHIFTS &&
				job !== undefined &&
				(job.requirements.length > 0 || job.shifts !== undefined)
			);
		},
	},
];

/** The steps reached and not yet paid. */
export function dueSteps(account: StepSource & Pick<EconomyAccount, "firstSteps">): FirstStep[] {
	const paid = account.firstSteps ?? [];
	return FIRST_STEPS.filter((step) => !paid.includes(step.id) && step.reached(account));
}

/** The first step still to be paid, in the order they are meant to be taken; undefined once all are done. */
export function nextStep(paid: readonly string[] | undefined): FirstStep | undefined {
	return FIRST_STEPS.find((step) => paid?.includes(step.id) !== true);
}

export function rewardText(reward: StepReward, questRate: number): string {
	if ("mesos" in reward) return formatMesos(atRate(reward.mesos, questRate));
	if ("bait" in reward) return `${String(reward.bait)} bait`;
	const name = `a ${findItem(reward.itemId)?.name ?? reward.itemId}`;
	return reward.itemId === "starter_rod" ? `${name} with ${String(STARTER_ROD_USES)} casts` : name;
}

/** What a command's reply says about the steps it finished, and which one comes next. */
export function stepsNote(done: readonly FirstStep[], next: FirstStep | undefined, questRate: number): string[] {
	if (done.length === 0) return [];
	const lines =
		done.length > 2
			? [
					`${icon("check")} **${String(done.length)} first steps** done. You got ${done.map((step) => rewardText(step.reward, questRate)).join(", ")}.`,
				]
			: done.map(
					(step) =>
						`${icon("check")} First step done: **${step.text}**. You got ${rewardText(step.reward, questRate)}.`,
				);
	return [
		...lines,
		next === undefined
			? "-# That was the last of your first steps. Well done!"
			: `-# Next: ${next.text} with ${next.how}, for ${rewardText(next.reward, questRate)}.`,
	];
}
