import { AuditLogConfig, type AuditLogSettings } from "@database/models/auditLog.schema";
import { ReadCache } from "@database/readCache.util";
import { auditIgnoredOf, auditMediaOf, type AuditMediaSettings } from "@testify/shared";

const UPSERT = {
	upsert: true as const,
	returnDocument: "after" as const,
	lean: true as const,
	setDefaultsOnInsert: true as const,
};

interface CopySettings {
	media: AuditMediaSettings;
	ignored: string[];
}

/** Read on every message that carries media, so it is kept like the prefix. */
const mediaCache = new ReadCache<CopySettings | null>();

function copySettingsOf(config: AuditLogSettings): CopySettings {
	return { media: auditMediaOf(config.media), ignored: auditIgnoredOf(config.ignoredChannelIds) };
}

async function cachedSettings(guildId: string): Promise<CopySettings | null> {
	return mediaCache.read(guildId, async () => {
		const config = await getAuditLogConfig(guildId);
		return config === null ? null : copySettingsOf(config);
	});
}

export async function getAuditLogConfig(guildId: string): Promise<AuditLogSettings | null> {
	return AuditLogConfig.findOne({ guildId }).lean<AuditLogSettings>().exec();
}

export async function setAuditLogConfig(
	guildId: string,
	channelId: string,
	enabledLogs: string[],
): Promise<AuditLogSettings> {
	const saved = (await AuditLogConfig.findOneAndUpdate(
		{ guildId },
		{ $set: { channelId, enabledLogs } },
		UPSERT,
	).exec()) as AuditLogSettings;
	// A server that had no log until now was cached as copying nothing.
	mediaCache.forget(guildId);
	return saved;
}

/** A server's media copy settings, or null while it has no audit log, which is when nothing is copied. */
export async function getAuditMedia(guildId: string): Promise<AuditMediaSettings | null> {
	return (await cachedSettings(guildId))?.media ?? null;
}

/** The channels and categories a server's log leaves out, or null while it has no audit log. */
export async function getAuditIgnored(guildId: string): Promise<string[] | null> {
	return (await cachedSettings(guildId))?.ignored ?? null;
}

/** Null when the server has no audit log to copy media into. */
export async function setAuditMedia(guildId: string, media: AuditMediaSettings): Promise<AuditMediaSettings | null> {
	return (await updateExisting(guildId, { media }))?.media ?? null;
}

/** Null when the server has no audit log to leave channels out of. */
export async function setAuditIgnored(guildId: string, channelIds: string[]): Promise<string[] | null> {
	return (await updateExisting(guildId, { ignoredChannelIds: auditIgnoredOf(channelIds) }))?.ignored ?? null;
}

async function updateExisting(
	guildId: string,
	change: Partial<Pick<AuditLogSettings, "media" | "ignoredChannelIds">>,
): Promise<CopySettings | null> {
	const updated = await AuditLogConfig.findOneAndUpdate({ guildId }, { $set: change }, { returnDocument: "after" })
		.lean<AuditLogSettings>()
		.exec();
	if (updated === null) {
		mediaCache.forget(guildId);
		return null;
	}
	return mediaCache.set(guildId, copySettingsOf(updated));
}

export async function disableAuditLog(guildId: string): Promise<boolean> {
	const deleted = (await AuditLogConfig.deleteOne({ guildId }).exec()).deletedCount > 0;
	mediaCache.forget(guildId);
	return deleted;
}

export async function purgeAuditLog(guildId: string): Promise<void> {
	await AuditLogConfig.deleteMany({ guildId }).exec();
	mediaCache.forget(guildId);
}

export function clearAuditMediaCache(): void {
	mediaCache.clear();
}
