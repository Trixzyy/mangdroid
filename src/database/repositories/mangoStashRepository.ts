import { DURABLE, heldAs, owing, rebooked } from "@database/economyBook.util";
import { MangoStashEntry } from "@database/models/mangoStash.schema";
import { type OwedNote } from "@database/models/moneyBook.schema";
import { HELD } from "@database/moneyHeld.util";
import { hasRoom, NOTHING_WAITING, stashHolder } from "@database/repositories/economyDayRepository";
import { payOut, writeHolding } from "@database/repositories/moneyRepository";

export async function getStash(guildId: string): Promise<number> {
	return (await MangoStashEntry.findOne({ guildId }).select("held").lean<{ held: number }>().exec())?.held ?? 0;
}

/** A catch out of somebody's bag, or their wallet's share. */
export async function addToStash(
	guildId: string,
	amount: number,
	source: "stash-catch" | "stash-robbed",
): Promise<void> {
	if (!Number.isFinite(amount) || amount <= 0) return;
	const book = heldAs({ [source]: amount });
	await MangoStashEntry.updateOne(
		{ guildId },
		{ $inc: { held: amount, ...book.$inc }, $set: book.$set },
		{ upsert: true },
	).exec();
}

const TAKES = 20;

/**
 * Pays somebody `share` of the stash, at most `cap`, and answers how much that was; null when it holds less than
 * `floor`, or when `OWED_LIMIT` finds are still to be paid out of it. Taken only from the amount it was worked out
 * from, so two finds at once each get a share of what is really there, and written on the stash as owed in the same
 * update, so it arrives whatever happens.
 *
 * Whoever finds it has an account, so one that is gone by then was deleted while they were out: the find ends there
 * rather than open another for them.
 */
export async function payFromStash(
	guildId: string,
	userId: string,
	{ share, cap, floor }: { share: number; cap: number; floor: number },
): Promise<number | null> {
	for (let attempt = 0; attempt < TAKES; attempt += 1) {
		const held = await getStash(guildId);
		if (held < floor) return null;
		const found = Math.min(Math.floor(held * share), cap);
		const note: OwedNote = { ...owing(userId, { "stash-found": found }), onlyIfOpen: true };
		const taken = await MangoStashEntry.updateOne(
			{ guildId, held, ...hasRoom },
			{ $inc: { held: -found }, $push: { owed: note }, $set: { unwritten: true } },
			DURABLE,
		).exec();
		if (taken.modifiedCount !== 1) {
			if ((await MangoStashEntry.exists({ guildId, ...hasRoom }).exec()) === null) return null;
			continue;
		}
		await payOut(stashHolder(guildId), note);
		return found;
	}
	throw new Error("The stash was too busy to take anything out of.");
}

const PURGE_ROUNDS = 5;

export async function purgeStash(guildId: string): Promise<void> {
	for (let round = 0; round < PURGE_ROUNDS; round += 1) {
		await MangoStashEntry.updateOne({ guildId, held: { $ne: 0 } }, rebooked(HELD.stash, "held-closed", { held: 0 }), {
			updatePipeline: true,
		}).exec();
		await writeHolding(stashHolder(guildId));
		await MangoStashEntry.deleteOne({ guildId, held: 0, ...NOTHING_WAITING }).exec();
		// Somebody who found some and cannot be paid yet keeps the record there, with nothing else in it.
		const left = { guildId, $or: [{ held: { $ne: 0 } }, { "owed.0": { $exists: false } }] };
		if ((await MangoStashEntry.exists(left).exec()) === null) return;
	}
	throw new Error("A stash could not be deleted yet: it kept being added to.");
}
