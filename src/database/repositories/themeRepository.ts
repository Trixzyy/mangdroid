import { hostTheme } from "@config/instance";
import { ServerTheme, type ThemeRecord } from "@database/models/theme.schema";
import { ReadCache } from "@database/readCache.util";
import { THEME_COLOUR_KEYS, themeOf, type ResolvedTheme, type ThemeOverrides, type ThemePatch } from "@testify/shared";

const cache = new ReadCache<ResolvedTheme>();

const FIELDS = THEME_COLOUR_KEYS.join(" ");

export async function getServerTheme(guildId: string): Promise<ResolvedTheme> {
	return cache.read(guildId, () => readTheme(guildId));
}

async function readTheme(guildId: string): Promise<ResolvedTheme> {
	const stored = await ServerTheme.findOne({ guildId }).select(FIELDS).lean<Partial<ThemeRecord>>().exec();
	const overrides: ThemeOverrides = {};
	for (const key of THEME_COLOUR_KEYS) {
		const value = stored?.[key];
		if (typeof value === "string") overrides[key] = value;
	}
	return themeOf(hostTheme(), overrides);
}

export async function saveServerTheme(
	guildId: string,
	patch: ThemePatch,
	updatedBy: string | null,
): Promise<ResolvedTheme> {
	const set: ThemeOverrides = {};
	for (const key of THEME_COLOUR_KEYS) {
		const value = patch[key];
		if (value === null) continue;
		if (value !== undefined) set[key] = value;
	}
	try {
		const $unset = Object.fromEntries(THEME_COLOUR_KEYS.filter((key) => patch[key] === null).map((key) => [key, 1]));
		await ServerTheme.updateOne(
			{ guildId },
			{ $set: { ...set, updatedBy }, ...(Object.keys($unset).length > 0 ? { $unset } : {}) },
			{ upsert: true, setDefaultsOnInsert: true },
		).exec();
	} finally {
		cache.forget(guildId);
	}
	return getServerTheme(guildId);
}

export async function resetServerTheme(guildId: string): Promise<ResolvedTheme> {
	await ServerTheme.deleteOne({ guildId }).exec();
	cache.forget(guildId);
	return getServerTheme(guildId);
}

export async function purgeTheme(guildId: string): Promise<void> {
	await ServerTheme.deleteMany({ guildId }).exec();
	cache.forget(guildId);
}

export function clearThemeCache(): void {
	cache.clear();
}
