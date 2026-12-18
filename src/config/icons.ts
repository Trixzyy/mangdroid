/** Every icon the bot draws: its tile colour, what it means, and the emoji shown until it is uploaded. */

/** Every icon is uploaded as an application emoji named `md_<icon>`; nothing else is ever touched. */
export const ICON_PREFIX = "md_";

/** An animated icon's emoji is its static name with this on the end. */
export const ANIMATED_SUFFIX = "_anim";

/** The tile colours, by token; `assets/emoji/palette.json` holds what each one is. */
export const ICON_COLOURS = ["green", "red", "amber", "mango", "blue", "grey", "purple", "pink", "cyan"] as const;

export type IconColour = (typeof ICON_COLOURS)[number];

export interface IconDefinition {
	readonly colour: IconColour;
	readonly fallback: string;
	readonly meaning: string;
	readonly animated?: true;
}

export const ICONS = {
	check: { colour: "green", fallback: "✅", meaning: "Success, done, accepted" },
	cross: { colour: "red", fallback: "❌", meaning: "Error, refused, closed" },
	warning: { colour: "amber", fallback: "⚠️", meaning: "Warning, something to fix" },
	info: { colour: "blue", fallback: "ℹ️", meaning: "Information" },
	sort: { colour: "grey", fallback: "↕️", meaning: "Sorting and ordering" },
	first: { colour: "grey", fallback: "⏮️", meaning: "First page, previous track" },
	previous: { colour: "grey", fallback: "⬅️", meaning: "Previous page, back" },
	next: { colour: "grey", fallback: "➡️", meaning: "Next page" },
	last: { colour: "grey", fallback: "⏭️", meaning: "Last page, skip track" },
	plus: { colour: "green", fallback: "➕", meaning: "Add, joined" },
	minus: { colour: "red", fallback: "➖", meaning: "Remove, left" },
	lock: { colour: "grey", fallback: "🔒", meaning: "Locked, closed" },
	unlock: { colour: "grey", fallback: "🔓", meaning: "Unlocked, verification" },
	mango: { colour: "mango", fallback: "🥭", meaning: "The brand, celebrations and confetti", animated: true },
	mesos: { colour: "mango", fallback: "🪙", meaning: "The currency, mesos", animated: true },
	wallet: { colour: "mango", fallback: "👛", meaning: "Wallet balance" },
	bank: { colour: "blue", fallback: "🏦", meaning: "Bank balance" },
	levelup: { colour: "purple", fallback: "📈", meaning: "Levelling, level up", animated: true },
	clipboard: { colour: "grey", fallback: "📋", meaning: "Logs, lists, quests" },
	verified: { colour: "cyan", fallback: "☑️", meaning: "Verified" },
	star: { colour: "amber", fallback: "⭐", meaning: "Star, prestige, perks", animated: true },
	mail: { colour: "blue", fallback: "📬", meaning: "Mail, messages, invites" },
	trophy: { colour: "amber", fallback: "🏆", meaning: "Achievements, winners", animated: true },
	clock: { colour: "grey", fallback: "⏰", meaning: "Time, reminders, waiting" },
	community: { colour: "green", fallback: "👥", meaning: "Community, people, welcome" },
	moneybag: { colour: "mango", fallback: "💰", meaning: "The economy" },
	controller: { colour: "purple", fallback: "🎮", meaning: "Fun" },
	dice: { colour: "purple", fallback: "🎲", meaning: "Games" },
	book: { colour: "blue", fallback: "📚", meaning: "Information, help, guides" },
	shield: { colour: "blue", fallback: "🛡️", meaning: "Moderation and protection" },
	music: { colour: "pink", fallback: "🎵", meaning: "Music" },
	settings: { colour: "grey", fallback: "⚙️", meaning: "Settings" },
	ticket: { colour: "cyan", fallback: "🎫", meaning: "Tickets, lottery" },
	gift: { colour: "pink", fallback: "🎁", meaning: "Giveaways, gifts", animated: true },
	chat: { colour: "cyan", fallback: "💬", meaning: "Conversation, feedback" },
	crown: { colour: "amber", fallback: "👑", meaning: "The bot's owners" },
	hash: { colour: "purple", fallback: "🔢", meaning: "Counting" },
	wrench: { colour: "grey", fallback: "🛠️", meaning: "Maintenance, troubleshooting" },
	arrow: { colour: "grey", fallback: "➜", meaning: "A pointer or bullet" },
	play: { colour: "grey", fallback: "▶️", meaning: "Play, resume" },
	pause: { colour: "grey", fallback: "⏸️", meaning: "Pause, frozen" },
	stop: { colour: "grey", fallback: "⏹️", meaning: "Stop" },
	shuffle: { colour: "grey", fallback: "🔀", meaning: "Shuffle" },
	refresh: { colour: "grey", fallback: "🔄", meaning: "Refresh, repeat" },
	volume_down: { colour: "grey", fallback: "🔉", meaning: "Volume down" },
	volume_up: { colour: "grey", fallback: "🔊", meaning: "Volume up, voice" },
	trash: { colour: "red", fallback: "🗑️", meaning: "Delete" },
	search: { colour: "grey", fallback: "🔍", meaning: "Search, look closer" },
	megaphone: { colour: "blue", fallback: "📣", meaning: "Announcements and notices" },
	bell: { colour: "amber", fallback: "🔔", meaning: "Notify again" },
	bulb: { colour: "amber", fallback: "💡", meaning: "Ideas and suggestions" },
	cake: { colour: "pink", fallback: "🎂", meaning: "Birthdays" },
	tag: { colour: "cyan", fallback: "🏷️", meaning: "Roles" },
	cart: { colour: "mango", fallback: "🛒", meaning: "The shop" },
	box: { colour: "mango", fallback: "📦", meaning: "Inventory and bag" },
	chart: { colour: "blue", fallback: "📊", meaning: "Statistics" },
	image: { colour: "blue", fallback: "🖼️", meaning: "Pictures and media" },
	pencil: { colour: "grey", fallback: "📝", meaning: "Forms, applications, editing" },
	alarm: { colour: "red", fallback: "🚨", meaning: "Alarm, a failure to look at now" },
	target: { colour: "red", fallback: "🎯", meaning: "Bounties" },
	on: { colour: "green", fallback: "🟢", meaning: "Switched on, running" },
	off: { colour: "grey", fallback: "🔴", meaning: "Switched off, stopped" },
	todo: { colour: "grey", fallback: "▫️", meaning: "Not done yet" },
	reply: { colour: "grey", fallback: "↩️", meaning: "Reply, withdrawn" },
	flag: { colour: "red", fallback: "🚩", meaning: "Reports and bugs" },
	globe: { colour: "blue", fallback: "🌍", meaning: "Every server" },
	home: { colour: "grey", fallback: "🏠", meaning: "This server" },
} as const satisfies Record<string, IconDefinition>;

export type IconName = keyof typeof ICONS;

export type AnimatedIconName = {
	[K in IconName]: (typeof ICONS)[K] extends { readonly animated: true } ? K : never;
}[IconName];

export const ICON_NAMES = Object.keys(ICONS) as IconName[];
