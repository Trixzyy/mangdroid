import { GOAL, PLANTATION } from "@config/constants";
import { type EconomyAccount } from "@database/models/economy.schema";
import { type KeptTitle } from "@database/models/economyOpening.schema";
import { type GoalCount } from "@database/repositories/serverGoalRepository";
import { GOAL_TITLE, MOMENT_TITLES, STASH_TITLE } from "@lib/economy/cosmetics.util";
import { shareOf } from "@lib/economy/goal.util";

type Before = Pick<EconomyAccount, "userId" | "cosmetics" | "deeds" | "goal" | "lastGoal">;

/** The titles a reset gives back: the ones each account had, and the ones it had earned and not been given yet. */
export function titlesToKeep(accounts: readonly Before[], goals: readonly GoalCount[]): KeptTitle[] {
	const reached = goals.filter(({ trips, target }) => trips >= target);
	const earned: Record<string, (account: Before) => boolean> = {
		[GOAL_TITLE]: (account) => reached.some(({ week }) => (shareOf(account, week)?.trips ?? 0) >= GOAL.minTrips),
		[STASH_TITLE]: (account) => (account.deeds?.scout ?? 0) >= PLANTATION.titleTrips,
	};
	return accounts.flatMap((account) =>
		MOMENT_TITLES.filter(
			(title) => account.cosmetics?.includes(title) === true || earned[title]?.(account) === true,
		).map((title) => ({ userId: account.userId, title })),
	);
}
