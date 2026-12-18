import { StaffSettingsConfig, type StaffSettingsRecord } from "@database/models/staff.schema";
import { ReadCache } from "@database/readCache.util";

export type StoredStaffSettings = Pick<
	StaffSettingsRecord,
	"enabled" | "levels" | "actions" | "limits" | "requestChannelId"
>;

const FIELDS = "enabled levels actions limits requestChannelId";

/** Asked whenever somebody runs a moderation command they lack Discord's permission for, so it is cached. */
const cache = new ReadCache<StoredStaffSettings | null>();

export async function getStaffSettings(guildId: string): Promise<StoredStaffSettings | null> {
	return cache.read(guildId, () =>
		StaffSettingsConfig.findOne({ guildId }).select(FIELDS).lean<StoredStaffSettings>().exec(),
	);
}

export async function saveStaffSettings(
	guildId: string,
	settings: StoredStaffSettings,
	updatedBy: string | null,
): Promise<StoredStaffSettings> {
	try {
		return await StaffSettingsConfig.findOneAndUpdate(
			{ guildId },
			{ $set: { ...settings, updatedBy } },
			{ upsert: true, returnDocument: "after", setDefaultsOnInsert: true, runValidators: true },
		)
			.select(FIELDS)
			.lean<StoredStaffSettings>()
			.exec();
	} finally {
		cache.forget(guildId);
	}
}

export async function purgeStaffSettings(guildId: string): Promise<void> {
	await StaffSettingsConfig.deleteMany({ guildId }).exec();
	cache.forget(guildId);
}

export function clearStaffCache(): void {
	cache.clear();
}
