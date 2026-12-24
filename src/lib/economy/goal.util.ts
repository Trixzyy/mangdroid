import { DAY_MS, GOAL } from "@config/constants";
import { type EconomyAccount, type GoalShare } from "@database/models/economy.schema";
import { type Deed } from "@lib/economy/quests.util";

/** The week's shared goal: when a week starts, how big its goal is, and who may claim a share of it. */

const WEEK_DAYS = 7;
const TRIPS: readonly Deed[] = ["fish", "hunt", "scout"];

export function countsForGoal(deed: Deed): boolean {
	return TRIPS.includes(deed);
}

/** The Monday a moment's week started on, in UTC, which is when a new goal begins. */
export function goalWeek(now: number): string {
	const sinceMonday = (new Date(now).getUTCDay() + WEEK_DAYS - 1) % WEEK_DAYS;
	return new Date(now - sinceMonday * DAY_MS).toISOString().slice(0, 10);
}

export function weekBefore(week: string): string {
	return new Date(Date.parse(week) - WEEK_DAYS * DAY_MS).toISOString().slice(0, 10);
}

export function weekEndsAt(week: string): number {
	return Date.parse(week) + WEEK_DAYS * DAY_MS;
}

/** A little more than the server managed last week, in round tens, and never less than a small server can do. */
export function targetAfter(lastTrips: number): number {
	return Math.max(GOAL.minTarget, Math.ceil((lastTrips * GOAL.growth) / 10) * 10);
}

/** What somebody did towards one week's goal, wherever on the account that week is kept. */
export function shareOf(account: Pick<EconomyAccount, "goal" | "lastGoal">, week: string): GoalShare | null {
	return [account.goal, account.lastGoal].find((share) => share?.week === week) ?? null;
}

export interface GoalWeek {
	week: string;
	/** Everybody's trips together. */
	trips: number;
	target: number;
	/** This member's own trips. */
	mine: number;
	paid: boolean;
}

export function claimable(goal: GoalWeek): boolean {
	return goal.trips >= goal.target && goal.mine >= GOAL.minTrips && !goal.paid;
}
