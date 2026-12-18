import { AntiNukeSettingsConfig, type AntiNukeSettingsRecord } from "@database/models/antiNuke.schema";
import { ReadCache } from "@database/readCache.util";

export type StoredAntiNuke = Pick<
	AntiNukeSettingsRecord,
	"enabled" | "tier" | "alertChannelId" | "trustedUserIds" | "trustedRoleIds" | "autoUndo"
>;

const FIELDS = "enabled tier alertChannelId trustedUserIds trustedRoleIds autoUndo";

/** Read on every audit log entry in every server, so it is cached. */
const cache = new ReadCache<StoredAntiNuke | null>();

export async function getAntiNukeSettings(guildId: string): Promise<StoredAntiNuke | null> {
	return cache.read(guildId, () =>
		AntiNukeSettingsConfig.findOne({ guildId }).select(FIELDS).lean<StoredAntiNuke>().exec(),
	);
}

export async function saveAntiNukeSettings(
	guildId: string,
	settings: StoredAntiNuke,
	updatedBy: string | null,
): Promise<StoredAntiNuke> {
	try {
		return await AntiNukeSettingsConfig.findOneAndUpdate(
			{ guildId },
			{ $set: { ...settings, updatedBy } },
			{ upsert: true, returnDocument: "after", setDefaultsOnInsert: true, runValidators: true },
		)
			.select(FIELDS)
			.lean<StoredAntiNuke>()
			.exec();
	} finally {
		cache.forget(guildId);
	}
}

export async function purgeAntiNukeSettings(guildId: string): Promise<void> {
	await AntiNukeSettingsConfig.deleteMany({ guildId }).exec();
	cache.forget(guildId);
}

export function clearAntiNukeCache(): void {
	cache.clear();
}
