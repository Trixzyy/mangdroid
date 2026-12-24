import { TreasureConfig, type TreasureConfigSettings } from "@database/models/treasure.schema";
import { ReadCache } from "@database/readCache.util";

/** Read on every message, so the answer is cached and replaced on every write. */
const cache = new ReadCache<TreasureConfigSettings | null>();

const UPSERT = {
	upsert: true as const,
	returnDocument: "after" as const,
	lean: true as const,
	setDefaultsOnInsert: true as const,
};

export async function getTreasureConfig(guildId: string): Promise<TreasureConfigSettings | null> {
	return cache.read(guildId, async () => TreasureConfig.findOne({ guildId }).lean<TreasureConfigSettings>().exec());
}

export async function saveTreasureConfig(
	guildId: string,
	fields: Partial<Omit<TreasureConfigSettings, "guildId" | "createdAt" | "updatedAt">> & { lastModifiedBy: string },
): Promise<TreasureConfigSettings> {
	try {
		return (await TreasureConfig.findOneAndUpdate(
			{ guildId },
			{ $set: fields, $setOnInsert: { guildId, createdBy: fields.lastModifiedBy } },
			UPSERT,
		).exec()) as TreasureConfigSettings;
	} finally {
		cache.forget(guildId);
	}
}

export async function purgeTreasure(guildId: string): Promise<void> {
	await TreasureConfig.deleteMany({ guildId }).exec();
	cache.forget(guildId);
}

export function clearTreasureCache(): void {
	cache.clear();
}
