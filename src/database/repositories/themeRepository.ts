import { CACHE } from "@config/constants";
import { hostTheme } from "@config/instance";
import { ServerTheme, type ThemeRecord } from "@database/models/theme.schema";
import { THEME_COLOUR_KEYS, themeOf, type ResolvedTheme, type ThemeOverrides, type ThemePatch } from "@testify/shared";

const cache = new Map<string, { theme: ResolvedTheme; expiresAt: number }>();

const FIELDS = THEME_COLOUR_KEYS.join(" ");

export async function getServerTheme(guildId: string): Promise<ResolvedTheme> {
	const cached = cache.get(guildId);
	if (cached && cached.expiresAt > Date.now()) return cached.theme;

	const stored = await ServerTheme.findOne({ guildId }).select(FIELDS).lean<Partial<ThemeRecord>>().exec();
	const overrides: ThemeOverrides = {};
	for (const key of THEME_COLOUR_KEYS) {
		const value = stored?.[key];
		if (typeof value === "string") overrides[key] = value;
	}
	const theme = themeOf(hostTheme(), overrides);
	if (cache.size > CACHE.guildSettingsMaxEntries) cache.clear();
	cache.set(guildId, { theme, expiresAt: Date.now() + CACHE.guildSettingsTtlMs });
	return theme;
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
			{ $set: { ...set, updatedBy }, ...($unset && Object.keys($unset).length > 0 ? { $unset } : {}) },
			{ upsert: true, setDefaultsOnInsert: true },
		).exec();
	} finally {
		cache.delete(guildId);
	}
	return getServerTheme(guildId);
}

export async function resetServerTheme(guildId: string): Promise<ResolvedTheme> {
	await ServerTheme.deleteOne({ guildId }).exec();
	cache.delete(guildId);
	return getServerTheme(guildId);
}

export async function purgeTheme(guildId: string): Promise<void> {
	await ServerTheme.deleteMany({ guildId }).exec();
	cache.delete(guildId);
}

export function clearThemeCache(): void {
	cache.clear();
}
