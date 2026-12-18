import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { GIFEncoder } from "gifenc";
import { ANIMATIONS } from "../assets/emoji/src/animations";
import {
	duplicateNames,
	EMOJI_DIST,
	EMOJI_LIMITS,
	EMOJI_MANIFEST,
	EMOJI_ROOT,
	EMOJI_SOURCE,
	fileProblems,
	type ManifestEntry,
} from "./emojiFiles";
import { CATEGORIES } from "@config/categories";
import { ICON_COLOURS, ICON_NAMES, ICONS, type IconColour, type IconName } from "@config/icons";
import { THEME_EMOJI_ICONS } from "@config/theme";
import { emojiName } from "@core/emoji";

/** Renders every icon's SVG onto its tile as a PNG, the animated ones as GIFs, then writes the manifest and preview. */

const SIDE = EMOJI_LIMITS.side;
const REPO = resolve(EMOJI_ROOT, "..", "..");

export function readPalette(): Record<IconColour, string> {
	const palette = JSON.parse(readFileSync(join(EMOJI_ROOT, "palette.json"), "utf8")) as Record<string, unknown>;
	const problems = ICON_COLOURS.filter((token) => !/^#[0-9A-F]{6}$/i.test(String(palette[token])));
	const extra = Object.keys(palette).filter((token) => !(ICON_COLOURS as readonly string[]).includes(token));
	if (problems.length > 0 || extra.length > 0)
		throw new Error(`palette.json must give a hex colour for exactly ${ICON_COLOURS.join(", ")}.`);
	return palette as Record<IconColour, string>;
}

/** The symbol's markup, without the `<svg>` around it. */
export function glyphOf(svg: string): string {
	const open = svg.indexOf(">", svg.indexOf("<svg"));
	const close = svg.lastIndexOf("</svg>");
	if (open < 0 || close < 0) throw new Error("Not an SVG document.");
	return svg.slice(open + 1, close).trim();
}

export function onTile(glyph: string, colour: string): string {
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${String(SIDE)} ${String(SIDE)}" width="${String(SIDE)}" height="${String(SIDE)}"><rect width="${String(SIDE)}" height="${String(SIDE)}" rx="28" fill="${colour}"/>${glyph}</svg>`;
}

function render(svg: string): Resvg {
	return new Resvg(svg, { fitTo: { mode: "width", value: SIDE }, font: { loadSystemFonts: false } });
}

function rgbOf(hex: string): [number, number, number] {
	return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
}

/** Every opaque pixel is a mix of the tile and white, so 254 steps between the two lose nothing a quantiser would guess at. */
export function tilePalette(colour: string): number[][] {
	const tile = rgbOf(colour);
	const steps = Array.from({ length: 254 }, (_, step) =>
		tile.map((channel) => Math.round(channel + ((255 - channel) * step) / 253)),
	);
	return [[0, 0, 0], ...steps];
}

/** Index 0 is clear; anything else is the nearest step of the tile-to-white mix. */
export function indexFrame(rgba: Uint8Array, colour: string): Uint8Array {
	const tile = rgbOf(colour);
	const index = new Uint8Array(rgba.length / 4);
	for (let pixel = 0; pixel < index.length; pixel++) {
		const at = pixel * 4;
		if (rgba[at + 3]! < 128) continue;
		let along = 0;
		let span = 0;
		for (let channel = 0; channel < 3; channel++) {
			const range = 255 - tile[channel]!;
			along += (rgba[at + channel]! - tile[channel]!) * range;
			span += range * range;
		}
		const step = span === 0 ? 0 : Math.min(253, Math.max(0, Math.round((along / span) * 253)));
		index[pixel] = step + 1;
	}
	return index;
}

function gifOf(name: IconName, glyph: string, colour: string): Uint8Array {
	const animation = ANIMATIONS[name as keyof typeof ANIMATIONS];
	const gif = GIFEncoder();
	const palette = tilePalette(colour);
	const frameMs = Math.round(1_000 / animation.fps);
	for (let frame = 0; frame < animation.frames; frame++) {
		const pixels = render(onTile(animation.frame(frame / animation.frames, glyph), colour)).render().pixels;
		gif.writeFrame(indexFrame(pixels, colour), SIDE, SIDE, {
			palette,
			delay: frame === 0 ? animation.holdMs + frameMs : frameMs,
			transparent: true,
			transparentIndex: 0,
			dispose: 2,
		});
	}
	gif.finish();
	return gif.bytes();
}

function sourceFiles(dir: string): string[] {
	return readdirSync(dir, { recursive: true, encoding: "utf8" })
		.filter((file) => file.endsWith(".ts"))
		.map((file) => join(dir, file));
}

/** Which files use each icon, by its name or through `theme.emoji` and the categories. */
export function iconUsers(files: readonly { path: string; text: string }[]): Map<IconName, string[]> {
	const users = new Map<IconName, Set<string>>(ICON_NAMES.map((name) => [name, new Set()]));
	const themed = THEME_EMOJI_ICONS as Record<string, IconName>;
	const categories = Object.fromEntries(Object.entries(CATEGORIES).map(([key, look]) => [key, look.icon]));
	for (const { path, text } of files) {
		for (const match of text.matchAll(/\b(?:icon|iconData|animatedIcon|plainIcon)\(\s*"(\w+)"/g))
			users.get(match[1] as IconName)?.add(path);
		for (const match of text.matchAll(/\bicon:\s*"(\w+)"/g)) users.get(match[1] as IconName)?.add(path);
		for (const match of text.matchAll(/theme\.(?:emoji|plainEmoji)\.(\w+)/g)) {
			const name = match[1] === "confetti" ? "mango" : themed[match[1]!];
			if (name !== undefined) users.get(name)?.add(path);
		}
		for (const match of text.matchAll(/categoryEmoji\(\s*"(\w+)"/g)) {
			const name = categories[match[1]!];
			if (name !== undefined) users.get(name)?.add(path);
		}
	}
	return new Map([...users].map(([name, paths]) => [name, [...paths].sort()]));
}

const BACKGROUNDS = [
	{ label: "Dark", colour: "#313338", text: "#DBDEE1" },
	{ label: "Light", colour: "#FFFFFF", text: "#313338" },
] as const;

export function previewHtml(entries: readonly ManifestEntry[]): string {
	const sections = BACKGROUNDS.map((background) => {
		const cells = entries
			.map(
				(entry) =>
					`<figure><div>${[22, 48, 128].map((size) => `<img src="dist/${entry.file}" width="${String(size)}" height="${String(size)}" alt="">`).join("")}</div><figcaption>${entry.name}</figcaption></figure>`,
			)
			.join("\n");
		return `<section style="background:${background.colour};color:${background.text}">\n<h2>${background.label} (${background.colour})</h2>\n<div class="grid">\n${cells}\n</div>\n</section>`;
	}).join("\n");
	const inline = BACKGROUNDS.map(
		(background) =>
			`<p style="background:${background.colour};color:${background.text}">Inline at 22px: ${entries
				.filter((entry) => !entry.animated)
				.map(
					(entry) => `<img src="dist/${entry.file}" width="22" height="22" alt="${entry.name}" title="${entry.name}">`,
				)
				.join(" ")}</p>`,
	).join("\n");
	return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>mangdroid icons</title>
<style>
body { margin: 0; font: 14px/1.4 system-ui, sans-serif; }
section, p { padding: 16px 24px; margin: 0; }
h2 { margin: 0 0 12px; font-size: 16px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 16px; }
figure { margin: 0; }
figure div { display: flex; align-items: flex-end; gap: 12px; }
figcaption { margin-top: 4px; font-family: ui-monospace, monospace; font-size: 12px; }
p img { vertical-align: middle; }
</style>
</head>
<body>
${inline}
${sections}
</body>
</html>
`;
}

export function buildEmoji({ write = true }: { write?: boolean } = {}): {
	entries: ManifestEntry[];
	files: { name: string; bytes: Uint8Array }[];
} {
	const palette = readPalette();
	const sources = readdirSync(EMOJI_SOURCE).filter((file) => file.endsWith(".svg"));
	const sourceNames = sources.map((file) => file.slice(0, -".svg".length));
	const expected = ICON_NAMES.map((name) => emojiName(name));
	const problems = [
		...expected.filter((name) => !sourceNames.includes(name)).map((name) => `${name}: no ${name}.svg in src/`),
		...sourceNames.filter((name) => !expected.includes(name)).map((name) => `${name}.svg: not in src/config/icons.ts`),
		...duplicateNames(expected).map((name) => `${name}: two icons share this name`),
	];
	if (problems.length > 0) throw new Error(`The icons cannot be built:\n  ${problems.join("\n  ")}`);

	const users = iconUsers(
		sourceFiles(join(REPO, "src")).map((path) => ({
			path: relative(REPO, path).split("\\").join("/"),
			text: readFileSync(path, "utf8"),
		})),
	);
	const files = new Map<string, Uint8Array>();
	const entries: ManifestEntry[] = [];
	for (const name of ICON_NAMES) {
		const look = ICONS[name];
		const glyph = glyphOf(readFileSync(join(EMOJI_SOURCE, `${emojiName(name)}.svg`), "utf8"));
		const base = { meaning: look.meaning, colour: look.colour, usedBy: users.get(name) ?? [] };
		files.set(`${emojiName(name)}.png`, render(onTile(glyph, palette[look.colour])).render().asPng());
		entries.push({ name: emojiName(name), file: `${emojiName(name)}.png`, animated: false, ...base });
		if ("animated" in look) {
			files.set(`${emojiName(name, true)}.gif`, gifOf(name, glyph, palette[look.colour]));
			entries.push({ name: emojiName(name, true), file: `${emojiName(name, true)}.gif`, animated: true, ...base });
		}
	}

	const refused = entries.flatMap((entry) => fileProblems(entry.name, entry.animated, files.get(entry.file)!));
	if (refused.length > 0) throw new Error(`Files Discord would refuse:\n  ${refused.join("\n  ")}`);

	if (write) {
		rmSync(EMOJI_DIST, { recursive: true, force: true });
		mkdirSync(EMOJI_DIST, { recursive: true });
		for (const [file, bytes] of files) writeFileSync(join(EMOJI_DIST, file), bytes);
		writeFileSync(EMOJI_MANIFEST, `${JSON.stringify(entries, null, "\t")}\n`);
		writeFileSync(join(EMOJI_ROOT, "preview.html"), previewHtml(entries));
	}
	return { entries, files: [...files].map(([name, bytes]) => ({ name, bytes })) };
}

if (require.main === module) {
	try {
		const { entries } = buildEmoji();
		const animated = entries.filter((entry) => entry.animated).length;
		console.log(
			`Built ${String(entries.length - animated)} icons and ${String(animated)} animations into assets/emoji/dist.`,
		);
		console.log("Open assets/emoji/preview.html to look them over.");
	} catch (error: unknown) {
		console.error(error instanceof Error ? error.message : error);
		process.exit(1);
	}
}
