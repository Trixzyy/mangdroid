import { type ColorResolvable } from "discord.js";
import { CATEGORIES, type Category } from "@config/categories";
import type { IconName } from "@config/icons";
import { instanceConfig } from "@config/instance";
import { animatedIcon, icon, plainIcon } from "@core/emoji";
import { resolvedTheme } from "@core/theme";

/** Which icon each `theme.emoji` key shows. */
export const THEME_EMOJI_ICONS = {
	error: "cross",
	success: "check",
	warning: "warning",
	info: "info",
	arrow: "arrow",
	auditLog: "clipboard",
	coin: "mesos",
	bank: "bank",
	wallet: "wallet",
	counting: "hash",
	moderation: "shield",
	verify: "unlock",
	first: "first",
	previous: "previous",
	next: "next",
	last: "last",
	tick: "check",
	maintenance: "wrench",
} as const satisfies Record<string, IconName>;

export const theme = {
	/** Fixed meanings: outcomes, moderation and operator notices never follow the server theme. */
	colours: {
		default: "#ff9f1c",
		error: "Red",
		success: "Green",
		warning: "Yellow",
		info: "Blue",
		audit: "DarkPurple",
		severe: "DarkRed",
		notice: "Orange",
	} satisfies Record<string, ColorResolvable>,

	/** Each key reads its icon when it is used, so a module loaded before the icons were fetched still gets them. */
	emoji: themeEmoji(THEME_EMOJI_ICONS),
	/** The same keys as Unicode, for a title, a label or anything else that cannot show a custom emoji. */
	plainEmoji: plainEmoji(THEME_EMOJI_ICONS),
} as const;

type ThemeEmoji<T extends Record<string, IconName>> = { readonly [K in keyof T]: string } & {
	readonly confetti: string;
};

function themeEmoji<const T extends Record<string, IconName>>(names: T): ThemeEmoji<T> {
	const emoji = {} as Record<string, string>;
	for (const [key, name] of Object.entries(names))
		Object.defineProperty(emoji, key, { get: () => icon(name), enumerable: true });
	Object.defineProperty(emoji, "confetti", { get: () => animatedIcon("mango"), enumerable: true });
	return emoji as ThemeEmoji<T>;
}

function plainEmoji<const T extends Record<string, IconName>>(names: T): { readonly [K in keyof T]: string } {
	return Object.fromEntries(Object.entries(names).map(([key, name]) => [key, plainIcon(name)])) as {
		readonly [K in keyof T]: string;
	};
}

const THEMED_CATEGORIES: ReadonlySet<Category> = new Set([
	"community",
	"economy",
	"fun",
	"games",
	"info",
	"levelling",
	"music",
	"settings",
	"tickets",
	"giveaway",
]);

export function categoryColour(category: Category): ColorResolvable {
	if (THEMED_CATEGORIES.has(category)) {
		if (instanceConfig().embedColours === "category") return CATEGORIES[category].colour;
		return resolvedTheme().brand as ColorResolvable;
	}
	return CATEGORIES[category].colour;
}

export function themedCategory(category: Category): boolean {
	return THEMED_CATEGORIES.has(category);
}
