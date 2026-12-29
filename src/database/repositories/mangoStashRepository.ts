import { heldAs, rebooked, stagedAs } from "@database/economyBook.util";
import { MangoStashEntry } from "@database/models/mangoStash.schema";
import { HELD } from "@database/moneyHeld.util";
import { flushWaiting, NOTHING_WAITING, stashHolder } from "@database/repositories/economyDayRepository";

export async function getStash(guildId: string): Promise<number> {
	return (await MangoStashEntry.findOne({ guildId }).select("held").lean<{ held: number }>().exec())?.held ?? 0;
}

/** A catch out of somebody's bag, their wallet's share, or a find that could not be paid out and goes back. */
export async function addToStash(
	guildId: string,
	amount: number,
	source: "stash-catch" | "stash-robbed" | "stash-found",
): Promise<void> {
	if (!Number.isFinite(amount) || amount <= 0) return;
	const book = heldAs({ [source]: amount });
	await MangoStashEntry.updateOne(
		{ guildId },
		{ $inc: { held: amount, ...book.$inc }, $set: book.$set },
		{ upsert: true },
	).exec();
}

/**
 * Takes `share` of the stash out, at most `cap`, and answers how much that was; null when it holds less than `floor`.
 * Worked out and taken in one update, so two finds at once each get a share of what is really there.
 */
export async function takeFromStash(
	guildId: string,
	share: number,
	cap: number,
	floor: number,
): Promise<number | null> {
	const taken = { $min: [{ $floor: { $multiply: ["$held", share] } }, cap] };
	const before = await MangoStashEntry.findOneAndUpdate(
		{ guildId, held: { $gte: floor } },
		[
			{
				$set: {
					held: { $subtract: ["$held", taken] },
					...stagedAs("held", "stash-found", { $multiply: [taken, -1] }),
				},
			},
		],
		{ returnDocument: "before", updatePipeline: true, projection: { held: 1 } },
	)
		.lean<{ held: number }>()
		.exec();
	return before === null ? null : Math.min(Math.floor(before.held * share), cap);
}

const PURGE_ROUNDS = 5;

export async function purgeStash(guildId: string): Promise<void> {
	for (let round = 0; round < PURGE_ROUNDS; round += 1) {
		await MangoStashEntry.updateOne({ guildId, held: { $ne: 0 } }, rebooked(HELD.stash, "held-closed", { held: 0 }), {
			updatePipeline: true,
		}).exec();
		await flushWaiting(stashHolder(guildId));
		await MangoStashEntry.deleteOne({ guildId, held: 0, ...NOTHING_WAITING }).exec();
		if ((await MangoStashEntry.exists({ guildId }).exec()) === null) return;
	}
	throw new Error("A stash could not be deleted yet: it kept being added to.");
}
