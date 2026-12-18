/** The contrast a coloured glyph needs on both of Discord's backgrounds, and the shade that gives it. */

export const DISCORD_BACKGROUNDS = { dark: "#313338", light: "#FFFFFF" } as const;

/** WCAG's line for a graphic, which an icon in text is. */
export const GLYPH_CONTRAST = 3;

function channels(hex: string): [number, number, number] {
	return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number];
}

export function luminance(hex: string): number {
	const [r, g, b] = channels(hex).map((value) =>
		value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
	) as [number, number, number];
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
	const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
	return (light + 0.05) / (dark + 0.05);
}

export function readableOnBoth(hex: string): boolean {
	return (
		contrast(hex, DISCORD_BACKGROUNDS.dark) >= GLYPH_CONTRAST &&
		contrast(hex, DISCORD_BACKGROUNDS.light) >= GLYPH_CONTRAST
	);
}

function toHsl(hex: string): [number, number, number] {
	const [r, g, b] = channels(hex);
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const lightness = (max + min) / 2;
	if (max === min) return [0, 0, lightness];
	const span = max - min;
	const saturation = lightness > 0.5 ? span / (2 - max - min) : span / (max + min);
	const hue = max === r ? (g - b) / span + (g < b ? 6 : 0) : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
	return [hue / 6, saturation, lightness];
}

function toHex([hue, saturation, lightness]: [number, number, number]): string {
	const q = lightness < 0.5 ? lightness * (1 + saturation) : lightness + saturation - lightness * saturation;
	const p = 2 * lightness - q;
	const part = (t: number): number => {
		const at = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
		if (at < 1 / 6) return p + (q - p) * 6 * at;
		if (at < 1 / 2) return q;
		if (at < 2 / 3) return p + (q - p) * (2 / 3 - at) * 6;
		return p;
	};
	const rgb = saturation === 0 ? [lightness, lightness, lightness] : [part(hue + 1 / 3), part(hue), part(hue - 1 / 3)];
	return `#${rgb
		.map((value) =>
			Math.round(value * 255)
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")
		.toUpperCase()}`;
}

/** The tile colour if it reads on both backgrounds, otherwise the nearest shade of it, by lightness alone, that does. */
export function glyphShade(hex: string): string {
	if (readableOnBoth(hex)) return hex.toUpperCase();
	const [hue, saturation, lightness] = toHsl(hex);
	for (let step = 1; step <= 100; step++) {
		for (const towards of [-1, 1]) {
			const shade = toHex([hue, saturation, Math.min(1, Math.max(0, lightness + (towards * step) / 200))]);
			if (readableOnBoth(shade)) return shade;
		}
	}
	throw new Error(`No shade of ${hex} reads on both of Discord's backgrounds.`);
}
