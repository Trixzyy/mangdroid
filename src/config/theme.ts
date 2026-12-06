import { type ColorResolvable } from "discord.js";
import { CATEGORIES, type Category } from "@config/categories";
import { loadInstanceConfig } from "@config/instance";
import { resolvedTheme } from "@core/theme";

export const theme = {
	author: "Kkermit",
	repository: "https://github.com/Kkkermit/Testify",
	supportServer: "https://discord.gg/xcMVwAVjSD",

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

	emoji: {
		error: "<:cross:1570961043583410287>",
		success: "<:check:1570959183392546836>",
		warning: "<:warning:1570959189298126959>",
		info: "<:info:1570959184994897961>",
		arrow: "<:arrow:1570959157203443754>",
		auditLog: "📋",
		coin: "🪙",
		bank: "🏦",
		wallet: "👛",
		confetti: "<:mango:1570943864997428328>",
		counting: "🔢",
		moderation: "<:shield:1570959187553423410>",
		verify: "<:unlock:1570963016734744586>",
		first: "<:first:1570959180670697482>",
		previous: "<:previous:1570959178682470521>",
		next: "<:next:1570959174987292873>",
		last: "<:last:1570959625740746902>",
		tick: "<:tick:1570959181937115206>",
		maintenance: "🛠️",
	},
} as const;

const THEMED_CATEGORIES: ReadonlySet<Category> = new Set([
	"community",
	"economy",
	"casino",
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
		if (loadInstanceConfig().embedColours === "category") return CATEGORIES[category].colour;
		return resolvedTheme().brand as ColorResolvable;
	}
	return CATEGORIES[category].colour;
}

export function themedCategory(category: Category): boolean {
	return THEMED_CATEGORIES.has(category);
}
