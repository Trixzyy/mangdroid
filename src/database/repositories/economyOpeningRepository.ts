import { OPENING } from "@config/constants";
import { DURABLE } from "@database/economyBook.util";
import { EconomyOpeningEntry } from "@database/models/economyOpening.schema";

/** The first week after a reset, and the two titles it gives. The rules are in `docs/conventions/decisions/economy-reset.md`. */

export async function recordOpening(guildId: string, memberIds: readonly string[], openedAt: Date): Promise<void> {
	await EconomyOpeningEntry.updateOne(
		{ guildId },
		{ $set: { openedAt }, $addToSet: { memberIds: { $each: [...memberIds] } } },
		{ upsert: true, ...DURABLE },
	).exec();
}

/** The titles an account gets by being opened now; none in a server that was never reset. */
export async function openingTitlesFor(guildId: string, userId: string, now: number = Date.now()): Promise<string[]> {
	const [opening, before] = await Promise.all([
		EconomyOpeningEntry.findOne({ guildId }).select("openedAt").lean<{ openedAt: Date }>().exec(),
		EconomyOpeningEntry.exists({ guildId, memberIds: userId }).exec(),
	]);
	if (opening === null) return [];
	return [
		...(before === null ? [] : [OPENING.returningTitle]),
		...(now < opening.openedAt.getTime() + OPENING.lastsMs ? [OPENING.firstWeekTitle] : []),
	];
}

export async function purgeOpening(guildId: string): Promise<void> {
	await EconomyOpeningEntry.deleteOne({ guildId }).exec();
}
