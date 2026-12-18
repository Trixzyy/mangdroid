import type { IconName } from "@config/icons";
import { icon } from "@core/emoji";

/** One colour each, and no two the same: the stripe down an embed is how a reader tells them apart. */
export const CATEGORIES = {
	community: { label: "Community", icon: "community", colour: "Green" },
	economy: { label: "Economy", icon: "moneybag", colour: "Gold" },
	fun: { label: "Fun", icon: "controller", colour: "Yellow" },
	games: { label: "Games", icon: "dice", colour: "Orange" },
	info: { label: "Info", icon: "book", colour: "Blurple" },
	levelling: { label: "Levelling", icon: "levelup", colour: "Fuchsia" },
	moderation: { label: "Moderation", icon: "shield", colour: "DarkRed" },
	music: { label: "Music", icon: "music", colour: "LuminousVividPink" },
	settings: { label: "Settings", icon: "settings", colour: "Blue" },
	tickets: { label: "Tickets", icon: "ticket", colour: "DarkAqua" },
	giveaway: { label: "Giveaways", icon: "gift", colour: "Aqua" },
	developer: { label: "Feedback", icon: "chat", colour: "Purple" },
	owner: { label: "Owner", icon: "crown", colour: "DarkGrey" },
} as const satisfies Record<string, { label: string; icon: IconName; colour: string }>;

export type Category = keyof typeof CATEGORIES;

export const ALL_CATEGORIES = Object.keys(CATEGORIES) as Category[];

export const HIDDEN_CATEGORIES: Category[] = ["owner"];

export function isCategory(value: string): value is Category {
	return Object.hasOwn(CATEGORIES, value);
}

export function categoryLabel(category: Category): string {
	return CATEGORIES[category].label;
}

export function categoryIcon(category: Category): IconName {
	return CATEGORIES[category].icon;
}

export function categoryEmoji(category: Category): string {
	return icon(CATEGORIES[category].icon);
}
