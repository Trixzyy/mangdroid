/** The bot's icons, looked up by name among its application emojis, with a Unicode emoji until one is uploaded. */
import { type APIMessageComponentEmoji, ButtonStyle } from "discord.js";
import {
	ANIMATED_SUFFIX,
	type AnimatedGlyphIconName,
	type AnimatedIconName,
	ICON_NAMES,
	ICON_PREFIX,
	ICONS,
	type IconDefinition,
	type IconName,
	type IconVersion,
	iconVersions,
	VERSION_SUFFIX,
} from "@config/icons";

interface Uploaded {
	readonly id: string;
	readonly animated: boolean;
}

export interface ApplicationEmojiLike {
	readonly id: string;
	readonly name: string | null;
	readonly animated: boolean | null;
}

const uploaded = new Map<string, Uploaded>();

/** The application emoji name an icon's version is uploaded under. */
export function emojiName(name: IconName, version: IconVersion = "tile", animated = false): string {
	return `${ICON_PREFIX}${name}${VERSION_SUFFIX[version]}${animated ? ANIMATED_SUFFIX : ""}`;
}

/** Every emoji name the registry expects to find uploaded: each version `icons.ts` asks for, still and moving. */
export function expectedEmojiNames(): string[] {
	return ICON_NAMES.flatMap((name) => {
		const look: IconDefinition = ICONS[name];
		return [
			...iconVersions(name).map((version) => emojiName(name, version)),
			...(look.animated === true ? [emojiName(name, "tile", true)] : []),
			...(look.animatedGlyph === true ? [emojiName(name, "glyph", true)] : []),
		];
	});
}

/** Replaces what is known with these emojis, keeping only the bot's own `md_` ones. */
export function rememberIcons(emojis: Iterable<ApplicationEmojiLike>): void {
	uploaded.clear();
	for (const emoji of emojis) {
		if (emoji.name?.startsWith(ICON_PREFIX) !== true) continue;
		uploaded.set(emoji.name, { id: emoji.id, animated: emoji.animated === true });
	}
}

export function forgetIcons(): void {
	uploaded.clear();
}

/** The expected icons nobody has uploaded to this application yet. */
export function missingIcons(): string[] {
	return expectedEmojiNames().filter((name) => !uploaded.has(name));
}

interface Found {
	readonly key: string;
	readonly emoji: Uploaded;
}

/** The first of these versions that is uploaded, trying the tile last of all. */
function firstUploaded(name: IconName, versions: readonly IconVersion[], animated = false): Found | null {
	for (const version of versions) {
		const key = emojiName(name, version, animated);
		const emoji = uploaded.get(key);
		if (emoji !== undefined) return { key, emoji };
	}
	return null;
}

function mention(found: Found | null, name: IconName): string {
	if (found === null) return ICONS[name].fallback;
	return `<${found.emoji.animated ? "a" : ""}:${found.key}:${found.emoji.id}>`;
}

function data(found: Found | null, name: IconName): APIMessageComponentEmoji {
	if (found === null) return { name: ICONS[name].fallback };
	return { id: found.emoji.id, name: found.key, animated: found.emoji.animated };
}

/** The tile, for the start of a heading or a status line. */
export function icon(name: IconName): string {
	return mention(firstUploaded(name, ["tile"]), name);
}

/** The symbol alone in its colour, for inside a sentence or beside a number. */
export function inlineIcon(name: IconName): string {
	return mention(firstUploaded(name, ["glyph", "tile"]), name);
}

/** A select option's icon: the coloured glyph, since the menu is grey. */
export function iconData(name: IconName): APIMessageComponentEmoji {
	return data(firstUploaded(name, ["glyph", "tile"]), name);
}

/** A grey or link button wears the coloured glyph; a solid Primary, Success or Danger button the white one, beside its white label. */
export function buttonIcon(name: IconName, style: ButtonStyle = ButtonStyle.Secondary): APIMessageComponentEmoji {
	const solid = style === ButtonStyle.Primary || style === ButtonStyle.Success || style === ButtonStyle.Danger;
	return data(firstUploaded(name, solid ? ["white", "glyph", "tile"] : ["glyph", "tile"]), name);
}

/** The moving tile for a reward or a celebration, or the still one until it is uploaded. */
export function animatedIcon(name: AnimatedIconName): string {
	return mention(firstUploaded(name, ["tile"], true) ?? firstUploaded(name, ["tile"]), name);
}

/** The moving glyph for a reward written into a sentence, falling back through the still glyph and the tile. */
export function animatedInlineIcon(name: AnimatedGlyphIconName): string {
	return mention(firstUploaded(name, ["glyph"], true) ?? firstUploaded(name, ["glyph", "tile"]), name);
}

/** Always the Unicode emoji: a modal title or a command description shows a custom emoji as its raw text. */
export function plainIcon(name: IconName): string {
	return ICONS[name].fallback;
}

export interface IconLoad {
	readonly found: number;
	readonly missing: string[];
}

interface EmojiSource {
	readonly application: { readonly emojis: { fetch(): Promise<Iterable<[string, ApplicationEmojiLike]>> } } | null;
}

/** Reads the application's emojis once the client is ready. */
export async function loadIcons(client: EmojiSource): Promise<IconLoad> {
	if (client.application === null) return { found: 0, missing: missingIcons() };
	const emojis = await client.application.emojis.fetch();
	rememberIcons([...emojis].map(([, emoji]) => emoji));
	return { found: uploaded.size, missing: missingIcons() };
}
