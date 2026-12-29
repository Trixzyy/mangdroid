import { heldAs } from "@database/economyBook.util";
import { MangoStashEntry } from "@database/models/mangoStash.schema";

/** Something in the stash to start a test with, already there; the bot itself only takes it from somebody. */
export async function addToStash(
	guildId: string,
	amount: number,
	source: "stash-catch" | "stash-robbed",
): Promise<void> {
	const book = heldAs({ [source]: amount });
	await MangoStashEntry.updateOne(
		{ guildId },
		{ $inc: { held: amount, ...book.$inc }, $set: book.$set },
		{ upsert: true },
	).exec();
}
