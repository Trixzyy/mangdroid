/** Every icon the bot draws: its tile colour, what it means, and the emoji shown until it is uploaded. */

/** Every icon is uploaded as an application emoji named `md_<icon>`; nothing else is ever touched. */
export const ICON_PREFIX = "md_";

/** An animated icon's emoji is its static name with this on the end. */
export const ANIMATED_SUFFIX = "_anim";

/** The tile is every icon's own; a glyph is the symbol alone in its colour, a white glyph the symbol alone in white. */
export type IconVersion = "tile" | "glyph" | "white";

export const VERSION_SUFFIX: Record<IconVersion, string> = { tile: "", glyph: "_g", white: "_w" };

/** The tile colours, by token; `assets/emoji/palette.json` holds what each one is. */
export const ICON_COLOURS = [
	"green",
	"red",
	"amber",
	"mango",
	"blue",
	"grey",
	"purple",
	"pink",
	"cyan",
	// The profile colours the shop sells, each the same as its `colour` in cosmetics.util.ts.
	"leaf",
	"lagoon",
	"berry",
	"dusk",
	"ember",
	"gilded",
] as const;

export type IconColour = (typeof ICON_COLOURS)[number];

export interface IconDefinition {
	readonly colour: IconColour;
	readonly fallback: string;
	readonly meaning: string;
	readonly animated?: true;
	/** Uploaded as `md_<icon>_g`, for text and grey buttons. */
	readonly glyph?: true;
	/** Uploaded as `md_<icon>_w`, for Primary, Success and Danger buttons. */
	readonly white?: true;
	/** Uploaded as `md_<icon>_g_anim`, for a reward written into a sentence. */
	readonly animatedGlyph?: true;
}

export const ICONS = {
	check: { colour: "green", fallback: "✅", meaning: "Success, done, accepted", glyph: true, white: true },
	cross: { colour: "red", fallback: "❌", meaning: "Error, refused, closed", white: true },
	warning: { colour: "amber", fallback: "⚠️", meaning: "Warning, something to fix", glyph: true },
	info: { colour: "blue", fallback: "ℹ️", meaning: "Information" },
	sort: { colour: "grey", fallback: "↕️", meaning: "Sorting and ordering" },
	first: { colour: "grey", fallback: "⏮️", meaning: "First page, previous track", glyph: true },
	previous: { colour: "grey", fallback: "⬅️", meaning: "Previous page, back", glyph: true },
	next: { colour: "grey", fallback: "➡️", meaning: "Next page", glyph: true },
	last: { colour: "grey", fallback: "⏭️", meaning: "Last page, skip track", glyph: true },
	plus: { colour: "green", fallback: "➕", meaning: "Add, joined", glyph: true, white: true },
	minus: { colour: "red", fallback: "➖", meaning: "Remove, left" },
	lock: { colour: "grey", fallback: "🔒", meaning: "Locked, closed", glyph: true },
	unlock: { colour: "grey", fallback: "🔓", meaning: "Unlocked, verification", glyph: true, white: true },
	mango: { colour: "mango", fallback: "🥭", meaning: "The brand, celebrations and confetti", animated: true },
	mesos: {
		colour: "mango",
		fallback: "🪙",
		meaning: "The currency, mesos",
		animated: true,
		glyph: true,
		white: true,
		animatedGlyph: true,
	},
	wallet: { colour: "mango", fallback: "👛", meaning: "Wallet balance", glyph: true, white: true },
	briefcase: { colour: "mango", fallback: "💼", meaning: "Work, jobs and what they earn", glyph: true },
	bank: { colour: "blue", fallback: "🏦", meaning: "Bank balance", glyph: true, white: true },
	levelup: { colour: "purple", fallback: "📈", meaning: "Levelling, level up", animated: true, glyph: true },
	clipboard: { colour: "grey", fallback: "📋", meaning: "Logs, lists, quests", glyph: true, white: true },
	verified: { colour: "cyan", fallback: "☑️", meaning: "Verified" },
	star: { colour: "amber", fallback: "⭐", meaning: "Star, prestige, perks", animated: true, glyph: true, white: true },
	mail: { colour: "blue", fallback: "📬", meaning: "Mail, messages, invites", glyph: true },
	trophy: {
		colour: "amber",
		fallback: "🏆",
		meaning: "Achievements, winners",
		animated: true,
		glyph: true,
		white: true,
	},
	clock: { colour: "grey", fallback: "⏰", meaning: "Time, reminders, waiting", glyph: true },
	community: { colour: "green", fallback: "👥", meaning: "Community, people, welcome", glyph: true },
	moneybag: { colour: "mango", fallback: "💰", meaning: "The economy", glyph: true, white: true },
	controller: { colour: "purple", fallback: "🎮", meaning: "Fun", glyph: true },
	dice: { colour: "purple", fallback: "🎲", meaning: "Games", glyph: true },
	book: { colour: "blue", fallback: "📚", meaning: "Information, help, guides", glyph: true },
	shield: { colour: "blue", fallback: "🛡️", meaning: "Moderation and protection", glyph: true, white: true },
	music: { colour: "pink", fallback: "🎵", meaning: "Music", glyph: true },
	settings: { colour: "grey", fallback: "⚙️", meaning: "Settings", glyph: true },
	ticket: { colour: "cyan", fallback: "🎫", meaning: "Tickets, lottery", glyph: true, white: true },
	gift: { colour: "pink", fallback: "🎁", meaning: "Giveaways, gifts", animated: true, glyph: true, white: true },
	chat: { colour: "cyan", fallback: "💬", meaning: "Conversation, feedback", glyph: true },
	crown: { colour: "amber", fallback: "👑", meaning: "The bot's owners", glyph: true },
	hash: { colour: "purple", fallback: "🔢", meaning: "Counting", glyph: true },
	wrench: { colour: "grey", fallback: "🛠️", meaning: "Maintenance, troubleshooting", glyph: true },
	arrow: { colour: "grey", fallback: "➜", meaning: "A pointer or bullet" },
	play: { colour: "grey", fallback: "▶️", meaning: "Play, resume", glyph: true, white: true },
	pause: { colour: "grey", fallback: "⏸️", meaning: "Pause, frozen", glyph: true, white: true },
	stop: { colour: "grey", fallback: "⏹️", meaning: "Stop", white: true },
	shuffle: { colour: "grey", fallback: "🔀", meaning: "Shuffle", glyph: true },
	refresh: { colour: "grey", fallback: "🔄", meaning: "Refresh, repeat", glyph: true, white: true },
	volume_down: { colour: "grey", fallback: "🔉", meaning: "Volume down", glyph: true },
	volume_up: { colour: "grey", fallback: "🔊", meaning: "Volume up, voice", glyph: true },
	trash: { colour: "red", fallback: "🗑️", meaning: "Delete", white: true },
	search: { colour: "grey", fallback: "🔍", meaning: "Search, look closer", glyph: true },
	megaphone: { colour: "blue", fallback: "📣", meaning: "Announcements and notices", glyph: true, white: true },
	bell: { colour: "amber", fallback: "🔔", meaning: "Notify again", glyph: true },
	bulb: { colour: "amber", fallback: "💡", meaning: "Ideas and suggestions" },
	cake: { colour: "pink", fallback: "🎂", meaning: "Birthdays", glyph: true },
	tag: { colour: "cyan", fallback: "🏷️", meaning: "Roles", glyph: true, white: true },
	cart: { colour: "mango", fallback: "🛒", meaning: "The shop", glyph: true },
	box: { colour: "mango", fallback: "📦", meaning: "Inventory and bag", glyph: true },
	chart: { colour: "blue", fallback: "📊", meaning: "Statistics", glyph: true },
	image: { colour: "blue", fallback: "🖼️", meaning: "Pictures and media", glyph: true },
	pencil: { colour: "grey", fallback: "📝", meaning: "Forms, applications, editing", glyph: true },
	alarm: { colour: "red", fallback: "🚨", meaning: "Alarm, a failure to look at now" },
	target: { colour: "red", fallback: "🎯", meaning: "Bounties", glyph: true },
	on: { colour: "green", fallback: "🟢", meaning: "Switched on, running" },
	off: { colour: "grey", fallback: "🔴", meaning: "Switched off, stopped" },
	todo: { colour: "grey", fallback: "▫️", meaning: "Not done yet" },
	reply: { colour: "grey", fallback: "↩️", meaning: "Reply, withdrawn", glyph: true },
	flag: { colour: "red", fallback: "🚩", meaning: "Reports and bugs, and the weekly goal", glyph: true },
	globe: { colour: "blue", fallback: "🌍", meaning: "Every server", glyph: true, white: true },
	home: { colour: "grey", fallback: "🏠", meaning: "This server", glyph: true, white: true },
	swatch_leaf: { colour: "leaf", fallback: "🟩", meaning: "The profile colour Leaf" },
	swatch_lagoon: { colour: "lagoon", fallback: "🟦", meaning: "The profile colour Lagoon" },
	swatch_berry: { colour: "berry", fallback: "🟥", meaning: "The profile colour Berry" },
	swatch_dusk: { colour: "dusk", fallback: "🟪", meaning: "The profile colour Dusk" },
	swatch_ember: { colour: "ember", fallback: "🟧", meaning: "The profile colour Ember" },
	swatch_gilded: { colour: "gilded", fallback: "🟨", meaning: "The profile colour Gilded" },
} as const satisfies Record<string, IconDefinition>;

export type IconName = keyof typeof ICONS;

export type AnimatedIconName = {
	[K in IconName]: (typeof ICONS)[K] extends { readonly animated: true } ? K : never;
}[IconName];

export type AnimatedGlyphIconName = {
	[K in IconName]: (typeof ICONS)[K] extends { readonly animatedGlyph: true } ? K : never;
}[IconName];

export const ICON_NAMES = Object.keys(ICONS) as IconName[];

/** The versions an icon is uploaded in, the tile always first. */
export function iconVersions(name: IconName): IconVersion[] {
	const look: IconDefinition = ICONS[name];
	return [
		"tile",
		...(look.glyph === true ? (["glyph"] as const) : []),
		...(look.white === true ? (["white"] as const) : []),
	];
}
