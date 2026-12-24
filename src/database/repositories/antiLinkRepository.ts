import { AntiLink, type AntiLinkSettings } from "@database/models/antiLink.schema";
import { ReadCache } from "@database/readCache.util";

/** Asked on every message, and still answered from memory while the database is away. */
const cache = new ReadCache<AntiLinkSettings | null>();

const UPSERT = {
	upsert: true as const,
	returnDocument: "after" as const,
	lean: true as const,
	setDefaultsOnInsert: true as const,
};

export async function getAntiLink(guildId: string): Promise<AntiLinkSettings | null> {
	return cache.read(guildId, () => AntiLink.findOne({ guildId }).lean<AntiLinkSettings>().exec());
}

export async function setAntiLink(guildId: string, bypassPermission: string): Promise<AntiLinkSettings> {
	const saved = (await AntiLink.findOneAndUpdate(
		{ guildId },
		{ $set: { bypassPermission } },
		UPSERT,
	).exec()) as AntiLinkSettings;
	cache.set(guildId, saved);
	return saved;
}

export async function disableAntiLink(guildId: string): Promise<boolean> {
	const { deletedCount } = await AntiLink.deleteOne({ guildId }).exec();
	cache.forget(guildId);
	return deletedCount > 0;
}

export async function purgeAntiLink(guildId: string): Promise<void> {
	await AntiLink.deleteMany({ guildId }).exec();
	cache.forget(guildId);
}
