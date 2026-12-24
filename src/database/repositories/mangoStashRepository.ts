import { MangoStashEntry } from "@database/models/mangoStash.schema";

export async function getStash(guildId: string): Promise<number> {
	return (await MangoStashEntry.findOne({ guildId }).select("held").lean<{ held: number }>().exec())?.held ?? 0;
}

export async function addToStash(guildId: string, amount: number): Promise<void> {
	if (!Number.isFinite(amount) || amount <= 0) return;
	await MangoStashEntry.updateOne({ guildId }, { $inc: { held: amount } }, { upsert: true }).exec();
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
		[{ $set: { held: { $subtract: ["$held", taken] } } }],
		{ returnDocument: "before", updatePipeline: true, projection: { held: 1 } },
	)
		.lean<{ held: number }>()
		.exec();
	return before === null ? null : Math.min(Math.floor(before.held * share), cap);
}

export async function purgeStash(guildId: string): Promise<void> {
	await MangoStashEntry.deleteMany({ guildId }).exec();
}
