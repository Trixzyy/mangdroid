import { WordFilterConfig, type WordFilterRecord } from "@database/models/wordFilter.schema";
import { ReadCache } from "@database/readCache.util";
import { WORD_FILTER_FIELDS, type WordFilterFields, type WordFilterPatch, wordFilterOf } from "@testify/shared";

/** Read on every message in every server, so the answer is cached and replaced on every write. */
const cache = new ReadCache<WordFilterFields>();

const FIELDS = WORD_FILTER_FIELDS.join(" ");

export async function getWordFilter(guildId: string): Promise<WordFilterFields> {
	return cache.read(guildId, async () =>
		wordFilterOf(await WordFilterConfig.findOne({ guildId }).select(FIELDS).lean<Partial<WordFilterRecord>>().exec()),
	);
}

export async function saveWordFilter(
	guildId: string,
	changes: WordFilterPatch,
	updatedBy: string | null,
): Promise<WordFilterFields> {
	const set = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
	try {
		await WordFilterConfig.updateOne(
			{ guildId },
			{ $set: { ...set, updatedBy } },
			{ upsert: true, setDefaultsOnInsert: true },
		).exec();
	} finally {
		cache.forget(guildId);
	}
	return getWordFilter(guildId);
}

export async function purgeWordFilter(guildId: string): Promise<void> {
	await WordFilterConfig.deleteMany({ guildId }).exec();
	cache.forget(guildId);
}

export function clearWordFilterCache(): void {
	cache.clear();
}
