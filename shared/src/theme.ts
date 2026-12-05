import { z } from "zod";

export const THEME_COLOUR_KEYS = [
	"brand",
	"highlight",
	"backgroundFrom",
	"backgroundTo",
	"surface",
	"track",
	"text",
	"muted",
] as const;

export type ThemeColourKey = (typeof THEME_COLOUR_KEYS)[number];

export interface ResolvedTheme {
	brand: string;
	highlight: string;
	backgroundFrom: string;
	backgroundTo: string;
	surface: string;
	track: string;
	text: string;
	muted: string;
}

export type ThemeOverrides = Partial<ResolvedTheme>;

export const DEFAULT_THEME: ResolvedTheme = {
	brand: "#ff9f1c",
	highlight: "#ffc93c",
	backgroundFrom: "#1e1f22",
	backgroundTo: "#2b2d31",
	surface: "#313338",
	track: "#383a40",
	text: "#ffffff",
	muted: "#c9ccd1",
};

export const hexColour = z
	.string()
	.regex(/^#[0-9a-fA-F]{6}$/, "must be a #RRGGBB hex colour")
	.transform((value) => value.toLowerCase());

export const themePatch = z
	.object(Object.fromEntries(THEME_COLOUR_KEYS.map((key) => [key, hexColour.nullable().optional()])))
	.strict()
	.refine((patch) => Object.keys(patch).length > 0, "nothing to change") as z.ZodType<
	Partial<Record<ThemeColourKey, string | null>>
>;

export type ThemePatch = z.infer<typeof themePatch>;

export const themeOverrides = z
	.object(Object.fromEntries(THEME_COLOUR_KEYS.map((key) => [key, hexColour.optional()])))
	.strict();

export type ThemeOverridesInput = z.infer<typeof themeOverrides>;

export function themeOf(
	host: ThemeOverrides | null | undefined,
	override: ThemeOverrides | null | undefined,
): ResolvedTheme {
	return {
		brand: override?.brand ?? host?.brand ?? DEFAULT_THEME.brand,
		highlight: override?.highlight ?? host?.highlight ?? DEFAULT_THEME.highlight,
		backgroundFrom: override?.backgroundFrom ?? host?.backgroundFrom ?? DEFAULT_THEME.backgroundFrom,
		backgroundTo: override?.backgroundTo ?? host?.backgroundTo ?? DEFAULT_THEME.backgroundTo,
		surface: override?.surface ?? host?.surface ?? DEFAULT_THEME.surface,
		track: override?.track ?? host?.track ?? DEFAULT_THEME.track,
		text: override?.text ?? host?.text ?? DEFAULT_THEME.text,
		muted: override?.muted ?? host?.muted ?? DEFAULT_THEME.muted,
	};
}

export function hexRgb(hex: string): { r: number; g: number; b: number } {
	const value = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : DEFAULT_THEME.brand.slice(1);
	return {
		r: Number.parseInt(value.slice(0, 2), 16),
		g: Number.parseInt(value.slice(2, 4), 16),
		b: Number.parseInt(value.slice(4, 6), 16),
	};
}

export function darkerColour(hex: string, amount = 0.55): string {
	const { r, g, b } = hexRgb(hex);
	const mix = (channel: number) => Math.round(channel * amount);
	return `#${[mix(r), mix(g), mix(b)].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

export function colourAlpha(hex: string, alpha: number): string {
	const { r, g, b } = hexRgb(hex);
	return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(2)})`;
}

export function relativeLuminance(hex: string): number {
	const { r, g, b } = hexRgb(hex);
	const linear = (channel: number) => {
		const value = channel / 255;
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function contrastRatio(first: string, second: string): number {
	const a = relativeLuminance(first);
	const b = relativeLuminance(second);
	return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export interface ThemeContrastIssue {
	field: ThemeColourKey;
	against: "backgroundFrom" | "backgroundTo" | "surface";
	ratio: number;
}

export function themeContrastIssues(theme: ResolvedTheme): ThemeContrastIssue[] {
	const issues: ThemeContrastIssue[] = [];
	for (const field of ["text", "muted"] as const) {
		for (const against of ["backgroundFrom", "backgroundTo", "surface"] as const) {
			const ratio = contrastRatio(theme[field], theme[against]);
			if (ratio < 4.5) issues.push({ field, against, ratio });
		}
	}
	return issues;
}
