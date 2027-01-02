import { type Channel } from "discord.js";
import { GOAL } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { type EconomyAccount } from "@database/models/economy.schema";
import { claimGoalShare, countOwnTrip, findAccount } from "@database/repositories/economyRepository";
import { countServerTrip, getGoal } from "@database/repositories/serverGoalRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { sayInPublic } from "@lib/discord/channels.util";
import { GOAL_TITLE } from "@lib/economy/cosmetics.util";
import { type GoalWeek, goalWeek, shareOf, targetAfter, weekBefore } from "@lib/economy/goal.util";
import { formatNumber } from "@lib/format/format.util";
import { atRate } from "@testify/shared";

const targetFor = async (guildId: string, week: string): Promise<number> =>
	targetAfter((await getGoal(guildId, weekBefore(week)))?.trips ?? 0);

/** Counts a trip for the server and for whoever made it; answers the target when this was the trip that reached it. */
export async function countTrip(guildId: string, userId: string, now: number): Promise<number | null> {
	const week = goalWeek(now);
	await countOwnTrip(guildId, userId, week);
	const { trips, target } = await countServerTrip(guildId, week, () => targetFor(guildId, week));
	return trips === target ? target : null;
}

/** Tells the channel that the goal is reached, once, since a share has to be claimed. */
export async function announceGoal(
	client: Pick<TestifyClient, "logger">,
	channel: Channel | null,
	reached: number | null | undefined,
): Promise<void> {
	if (reached === null || reached === undefined) return;
	await sayInPublic(
		client,
		channel,
		`${icon("flag")} This server reached its weekly goal of **${formatNumber(reached)}** trips! ` +
			`Everybody who went on at least ${String(GOAL.minTrips)} can claim a reward with \`/quests goal\`.`,
	);
}

export interface GoalStatus {
	current: GoalWeek;
	/** Last week's, only while this member still has something to claim from it. */
	last: GoalWeek | null;
}

/** This week's goal and last week's, as they stand for one member. */
export async function readGoal(
	guildId: string,
	account: Pick<EconomyAccount, "goal" | "lastGoal">,
	now: number,
): Promise<GoalStatus> {
	const week = goalWeek(now);
	const [current, last] = await Promise.all([getGoal(guildId, week), getGoal(guildId, weekBefore(week))]);
	const mine = (of: string): Pick<GoalWeek, "mine" | "paid"> => {
		const share = shareOf(account, of);
		return { mine: share?.trips ?? 0, paid: share?.paid ?? false };
	};
	return {
		current: {
			week,
			trips: current?.trips ?? 0,
			target: current?.target ?? targetAfter(last?.trips ?? 0),
			...mine(week),
		},
		last: last === null ? null : { week: last.week, trips: last.trips, target: last.target, ...mine(last.week) },
	};
}

/** What claiming a share gave: its title only to somebody who did not have it yet. */
export interface GoalClaim {
	reward: number;
	title?: string;
}

/** Pays one member's share of a reached goal, this week's or last week's, once. */
export async function claimGoal(guildId: string, userId: string, week: string, now = Date.now()): Promise<GoalClaim> {
	const current = goalWeek(now);
	if (week !== current && week !== weekBefore(current)) {
		throw new UserFacingError("That goal is too old to claim. A share can be claimed until the end of the week after.");
	}
	const goal = await getGoal(guildId, week);
	if (goal === null || goal.trips < goal.target) {
		throw new UserFacingError("The server has not reached that goal yet.");
	}
	const isNew = (await findAccount(guildId, userId))?.cosmetics?.includes(GOAL_TITLE) !== true;
	const reward = atRate(GOAL.reward, (await getTuning(guildId)).questRate);
	if (!(await claimGoalShare(guildId, userId, week, GOAL.minTrips, reward, GOAL_TITLE))) {
		throw new UserFacingError(
			`You have claimed this already, or went on fewer than ${String(GOAL.minTrips)} trips that week.`,
		);
	}
	return { reward, ...(isNew ? { title: GOAL_TITLE } : {}) };
}
