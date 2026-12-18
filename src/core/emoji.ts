/** The bot's icons, looked up by name among its application emojis, with a Unicode emoji until one is uploaded. */
import type { APIMessageComponentEmoji } from "discord.js";
import { ANIMATED_SUFFIX, type AnimatedIconName, ICON_NAMES, ICON_PREFIX, ICONS, type IconName } from "@config/icons";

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

/** The application emoji name an icon is uploaded under. */
export function emojiName(name: IconName, animated = false): string {
	return `${ICON_PREFIX}${name}${animated ? ANIMATED_SUFFIX : ""}`;
}

/** Every emoji name the registry expects to find uploaded, static and animated. */
export function expectedEmojiNames(): string[] {
	return ICON_NAMES.flatMap((name) =>
		"animated" in ICONS[name] ? [emojiName(name), emojiName(name, true)] : [emojiName(name)],
	);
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

function mention(name: string, emoji: Uploaded): string {
	return `<${emoji.animated ? "a" : ""}:${name}:${emoji.id}>`;
}

/** An icon for message text: the uploaded emoji, or its Unicode stand-in. */
export function icon(name: IconName): string {
	const key = emojiName(name);
	const found = uploaded.get(key);
	return found === undefined ? ICONS[name].fallback : mention(key, found);
}

/** An icon for a button or a select option, which take the emoji as an object. */
export function iconData(name: IconName): APIMessageComponentEmoji {
	const key = emojiName(name);
	const found = uploaded.get(key);
	return found === undefined ? { name: ICONS[name].fallback } : { id: found.id, name: key, animated: found.animated };
}

/** The moving version of an icon for a reward or a celebration, or the still one until it is uploaded. */
export function animatedIcon(name: AnimatedIconName): string {
	const key = emojiName(name, true);
	const found = uploaded.get(key);
	return found === undefined ? icon(name) : mention(key, found);
}

/** Always the Unicode emoji: embed titles, field names, labels and placeholders show a custom emoji as text. */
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
