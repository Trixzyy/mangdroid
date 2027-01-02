import { OPENING } from "@config/constants";
import { DURABLE } from "@database/economyBook.util";
import { EconomyOpeningEntry, type KeptTitle } from "@database/models/economyOpening.schema";

/** The first week after a reset, and the titles it gives. The rules are in `docs/conventions/decisions/economy-reset.md`. */

export async function recordOpening(
	guildId: string,
	memberIds: readonly string[],
	openedAt: Date,
	kept: readonly KeptTitle[],
): Promise<void> {
	await EconomyOpeningEntry.updateOne(
		{ guildId },
		{ $set: { openedAt }, $addToSet: { memberIds: { $each: [...memberIds] }, keptTitles: { $each: [...kept] } } },
		{ upsert: true, ...DURABLE },
	).exec();
}

/** When this server's economy last started again after a reset; null in one that never did. */
export async function openedAt(guildId: string): Promise<Date | null> {
	const opening = await EconomyOpeningEntry.findOne({ guildId }).select("openedAt").lean<{ openedAt: Date }>().exec();
	return opening?.openedAt ?? null;
}

/** Adds titles to give back with the accounts opened from now on; false in a server that was never reset. */
export async function keepTitles(guildId: string, kept: readonly KeptTitle[]): Promise<boolean> {
	const { matchedCount } = await EconomyOpeningEntry.updateOne(
		{ guildId },
		{ $addToSet: { keptTitles: { $each: [...kept] } } },
		DURABLE,
	).exec();
	return matchedCount > 0;
}

/** The titles an account gets by being opened now; none in a server that was never reset. */
export async function openingTitlesFor(guildId: string, userId: string, now: number = Date.now()): Promise<string[]> {
	const [opening, before] = await Promise.all([
		EconomyOpeningEntry.findOne({ guildId })
			.select("openedAt keptTitles")
			.lean<{ openedAt: Date; keptTitles?: KeptTitle[] }>()
			.exec(),
		EconomyOpeningEntry.exists({ guildId, memberIds: userId }).exec(),
	]);
	if (opening === null) return [];
	return [
		...(before === null ? [] : [OPENING.returningTitle]),
		...(now < opening.openedAt.getTime() + OPENING.lastsMs ? [OPENING.firstWeekTitle] : []),
		...(opening.keptTitles ?? []).filter((kept) => kept.userId === userId).map((kept) => kept.title),
	];
}

export async function purgeOpening(guildId: string): Promise<void> {
	await EconomyOpeningEntry.deleteOne({ guildId }).exec();
}
