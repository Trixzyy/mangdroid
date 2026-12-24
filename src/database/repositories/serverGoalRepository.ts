import { type ServerGoal, ServerGoalEntry } from "@database/models/serverGoal.schema";

const DUPLICATE_KEY = 11_000;

export type GoalCount = Pick<ServerGoal, "week" | "trips" | "target">;

export async function getGoal(guildId: string, week: string): Promise<GoalCount | null> {
	return ServerGoalEntry.findOne({ guildId, week }).select("week trips target").lean<GoalCount>().exec();
}

/**
 * Counts one trip towards the week and answers the week as it stands after it, so exactly one trip is the one that
 * reaches the target. `target` is asked for only by the week's first trip, and never changes after it.
 */
export async function countServerTrip(
	guildId: string,
	week: string,
	target: () => Promise<number>,
): Promise<GoalCount> {
	const count = (): Promise<GoalCount | null> =>
		ServerGoalEntry.findOneAndUpdate({ guildId, week }, { $inc: { trips: 1 } }, { returnDocument: "after" })
			.lean<GoalCount>()
			.exec();

	const counted = await count();
	if (counted !== null) return counted;
	try {
		await ServerGoalEntry.create({ guildId, week, trips: 0, target: await target() });
	} catch (error) {
		// Another first trip opened the week in between, so this one only counts towards it.
		if ((error as { code?: number }).code !== DUPLICATE_KEY) throw error;
	}
	const opened = await count();
	if (opened === null) throw new Error(`The goal of ${guildId} for ${week} was deleted while a trip was counted.`);
	return opened;
}

export async function purgeGoals(guildId: string): Promise<void> {
	await ServerGoalEntry.deleteMany({ guildId }).exec();
}
