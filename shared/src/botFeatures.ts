import { type FeatureKey } from "./places";

/** The parts of the bot a host may switch off with `DISABLED_FEATURES`, each declared once with everything it owns. */

export const BOT_FEATURE_KEYS = [
	"music",
	"economy",
	"lottery",
	"treasure",
	"levelling",
	"tickets",
	"giveaways",
	"games",
	"fun",
	"modmail",
	"appeals",
	"applications",
	"starboard",
	"ideas",
	"temp-voice",
	"birthdays",
	"invites",
	"anti-nuke",
	"word-filter",
] as const;

export type BotFeature = (typeof BOT_FEATURE_KEYS)[number];

export interface BotFeatureParts {
	/** What the start-up log calls it. */
	label: string;
	/** Commands, or `command subcommand` for one subcommand of a command another feature shares. */
	commands: readonly string[];
	/** Button handlers, by the id their custom IDs start with. */
	buttons?: readonly string[];
	/** Right-click actions, by name. */
	menus?: readonly string[];
	messageHandlers?: readonly string[];
	/** Gateway events, by file name without `.event.ts`. */
	events?: readonly string[];
	/** Scheduled jobs, by timer name. */
	jobs?: readonly string[];
	/** API paths under `/api`; `:name` stands for any one segment, and a path covers everything under it. */
	routes?: readonly string[];
	/** Dashboard paths, written the same way. */
	screens?: readonly string[];
	/** Help articles, by id. */
	articles?: readonly string[];
	/** What the server overview and the channel pages list for it. */
	overview?: readonly FeatureKey[];
	/** Switched off with any of these, since it cannot work without them. */
	requires?: readonly BotFeature[];
}

const guild = (path: string): string => `/guilds/:guildId/${path}`;

export const BOT_FEATURES: Readonly<Record<BotFeature, BotFeatureParts>> = {
	music: {
		label: "Music",
		commands: ["music", "play"],
		buttons: ["music", "musicadd"],
		events: ["musicListeners"],
		jobs: ["music-scratch"],
		routes: [guild("music"), "/control/music"],
		screens: [guild("music")],
		articles: ["music", "music-access", "music-not-playing", "music-queue", "music-volume"],
	},
	economy: {
		label: "Economy",
		commands: [
			"balance",
			"bank",
			"beg",
			"bounty",
			"daily",
			"economy",
			"gather",
			"give currency",
			"give prize",
			"heist",
			"inventory",
			"leaderboard economy",
			"pet",
			"quests",
			"reset server",
			"reset user",
			"rob",
			"shop",
			"transfer",
			"work",
		],
		buttons: [
			"balance",
			"board",
			"bounty",
			"closeacct",
			"ecostats",
			"gather",
			"heist",
			"inv",
			"money",
			"pet",
			"quests",
			"shop",
			"tuning",
		],
		jobs: [
			"passive-income",
			"heists",
			"bounty-raids",
			"stuck-crews",
			"casino-refunds",
			"economy-totals",
			"economy-pulse",
		],
		routes: [guild("shop-roles"), guild("members/:userId/money"), guild("money"), guild("live-economy")],
		screens: [guild("economy"), guild("money"), guild("live-economy")],
		articles: [
			"bank-and-wallet",
			"bounties",
			"cooldown-message",
			"earning-money",
			"economy",
			"economy-admin",
			"economy-contracts",
			"economy-first-steps",
			"fishing-spots",
			"gathering",
			"heists",
			"jobs",
			"pets",
			"quests",
			"robbing",
			"shop",
		],
	},
	lottery: {
		label: "Lottery",
		commands: ["lottery"],
		buttons: ["lottery"],
		jobs: ["lottery"],
		routes: [guild("lottery")],
		screens: [guild("lottery")],
		articles: ["lottery"],
		overview: ["lottery"],
		requires: ["economy"],
	},
	treasure: {
		label: "Treasure drops",
		commands: ["treasure"],
		buttons: ["treasure"],
		messageHandlers: ["treasureDrops"],
		routes: [guild("treasure")],
		screens: [guild("treasure")],
		articles: ["treasure"],
		overview: ["treasure"],
		requires: ["economy"],
	},
	levelling: {
		label: "Levelling",
		commands: ["give xp", "leaderboard levels", "levelling", "rank", "reset levels"],
		buttons: ["levelling"],
		messageHandlers: ["levelling"],
		jobs: ["voice-xp"],
		routes: [guild("levelling"), guild("members/:userId/level"), guild("setup/levelling")],
		screens: [guild("levelling")],
		articles: ["level-rewards", "levelling", "levels-not-counting"],
		overview: ["levelling"],
	},
	tickets: {
		label: "Tickets",
		commands: ["ticket"],
		buttons: ["ticket"],
		routes: [guild("tickets")],
		screens: [guild("tickets")],
		articles: ["tickets", "tickets-for-staff"],
		overview: ["tickets"],
	},
	giveaways: {
		label: "Giveaways",
		commands: ["giveaway"],
		buttons: ["giveaway", "giveawayedit"],
		jobs: ["giveaways", "giveaways-first"],
		routes: [guild("giveaways")],
		screens: [guild("giveaways")],
		articles: ["giveaways"],
	},
	games: {
		label: "Games",
		commands: ["game"],
		articles: ["games"],
	},
	fun: {
		label: "Fun commands",
		commands: ["fun", "how"],
		articles: ["fun-commands"],
	},
	modmail: {
		label: "Mod mail",
		commands: ["modmail"],
		buttons: ["modmail", "modmailsettings", "report"],
		menus: ["Report message"],
		messageHandlers: ["modmailDirect", "modmailReplies"],
		routes: [guild("modmail")],
		screens: [guild("modmail")],
		articles: ["modmail"],
		overview: ["modmail"],
	},
	appeals: {
		label: "Ban appeals",
		commands: ["appeals"],
		buttons: ["appeal", "appealsettings"],
		routes: [guild("appeals"), "/appeals"],
		screens: [guild("appeals"), "/appeals"],
		articles: ["ban-appeals"],
		overview: ["appeals"],
	},
	applications: {
		label: "Moderation applications",
		commands: [],
		jobs: ["applications-expire"],
		routes: [guild("applications"), "/apply", "/applications"],
		screens: [guild("applications"), "/apply/:guildId", "/applications"],
		articles: ["applications"],
		overview: ["applications"],
	},
	starboard: {
		label: "Starboard",
		commands: ["starboard"],
		buttons: ["starboardsettings"],
		menus: ["Add to starboard"],
		events: ["starboardBulkDelete", "starboardDelete", "starboardReactionAdd", "starboardReactionRemove"],
		routes: [guild("starboard")],
		screens: [guild("starboard")],
		articles: ["starboard"],
		overview: ["starboard"],
	},
	ideas: {
		label: "Idea board",
		commands: ["idea"],
		buttons: ["idea", "ideasettings"],
		routes: [guild("ideas")],
		screens: [guild("ideas")],
		articles: ["ideas"],
		overview: ["ideas"],
	},
	"temp-voice": {
		label: "Join to create",
		commands: ["temp-voice"],
		buttons: ["tempvoicesettings"],
		events: ["tempVoice"],
		jobs: ["temp-voice", "temp-voice-first"],
		routes: [guild("temp-voice")],
		screens: [guild("temp-voice")],
		articles: ["temp-voice"],
		overview: ["temp-voice"],
	},
	birthdays: {
		label: "Birthdays",
		commands: ["birthday"],
		buttons: ["birthday"],
		jobs: ["birthdays", "birthdays-first"],
		routes: [guild("birthdays")],
		screens: [guild("birthdays")],
		articles: ["birthdays"],
		overview: ["birthdays"],
	},
	invites: {
		label: "Invite tracking",
		commands: ["invites"],
		buttons: ["invitesettings"],
		events: ["inviteCreate", "inviteDelete", "primeInvites"],
		routes: [guild("invites")],
		screens: [guild("invites")],
		articles: ["invite-tracking"],
		overview: ["invites"],
	},
	"anti-nuke": {
		label: "Staff levels and anti-nuke",
		commands: ["staff"],
		buttons: ["staff", "staffreq", "antinuke", "antiundo"],
		events: ["antiNuke", "antiNukeCases", "antiNukeRestart"],
		jobs: ["staff-requests", "anti-nuke-snapshot-first", "anti-nuke-snapshot"],
		routes: [guild("staff"), guild("anti-nuke")],
		screens: [guild("staff"), guild("anti-nuke")],
		articles: ["staff-levels", "anti-nuke"],
		overview: ["staff", "anti-nuke"],
	},
	"word-filter": {
		label: "Word filter",
		commands: ["word-filter"],
		buttons: ["wordfilter"],
		messageHandlers: ["wordFilter"],
		events: ["wordFilterEdit", "wordFilterJoin", "wordFilterNames"],
		routes: [guild("word-filter")],
		screens: [guild("word-filter")],
		articles: ["word-filter"],
		overview: ["word-filter"],
	},
};

/** What a reader assumes when it is not told otherwise: every feature on. */
export const NONE_OFF: ReadonlySet<BotFeature> = new Set();

/** Features this bot once had: a host that still names one in `DISABLED_FEATURES` is left running rather than refused. */
export const RETIRED_FEATURES: readonly string[] = ["casino"];

export function isBotFeature(value: string): value is BotFeature {
	return (BOT_FEATURE_KEYS as readonly string[]).includes(value);
}

/** What `asked` switches off: those, and every feature that requires one of them, with why each was added. */
export function switchedOff(asked: readonly BotFeature[]): {
	off: ReadonlySet<BotFeature>;
	pulled: { feature: BotFeature; because: BotFeature }[];
} {
	const off = new Set(asked);
	const pulled: { feature: BotFeature; because: BotFeature }[] = [];

	for (let grew = true; grew;) {
		grew = false;
		for (const feature of BOT_FEATURE_KEYS) {
			const because = BOT_FEATURES[feature].requires?.find((needed) => off.has(needed));
			if (off.has(feature) || because === undefined) continue;
			off.add(feature);
			pulled.push({ feature, because });
			grew = true;
		}
	}

	return { off, pulled };
}

type PartKind = "commands" | "buttons" | "menus" | "messageHandlers" | "events" | "jobs" | "articles";

/** The feature that owns a part, or null for a part no feature owns. */
export function ownerOf(kind: PartKind, name: string): BotFeature | null {
	return BOT_FEATURE_KEYS.find((feature) => BOT_FEATURES[feature][kind]?.includes(name) === true) ?? null;
}

/** Whether a part belongs to a feature that is off. */
export function partIsOff(off: ReadonlySet<BotFeature>, kind: PartKind, name: string): boolean {
	const owner = ownerOf(kind, name);
	return owner !== null && off.has(owner);
}

/** Whether `/command` or `/command subcommand` belongs to a feature that is off. */
export function commandIsOff(off: ReadonlySet<BotFeature>, command: string, subcommand?: string | null): boolean {
	return (
		partIsOff(off, "commands", command) ||
		(typeof subcommand === "string" && partIsOff(off, "commands", `${command} ${subcommand}`))
	);
}

const segments = (path: string): string[] => path.split("/").filter((segment) => segment !== "");

/** Whether `path` is `pattern` or under it, where a `:name` segment in the pattern matches any one segment. */
export function pathUnder(pattern: string, path: string): boolean {
	const want = segments(pattern);
	const have = segments(path);
	return want.length <= have.length && want.every((segment, at) => segment.startsWith(":") || segment === have[at]);
}

/** The off feature an API path under `/api` belongs to, or null. */
export function routeIsOff(off: ReadonlySet<BotFeature>, path: string): BotFeature | null {
	return (
		BOT_FEATURE_KEYS.find(
			(feature) => off.has(feature) && (BOT_FEATURES[feature].routes ?? []).some((route) => pathUnder(route, path)),
		) ?? null
	);
}

/** The off feature a dashboard path belongs to, or null. */
export function screenIsOff(off: ReadonlySet<BotFeature>, path: string): BotFeature | null {
	return (
		BOT_FEATURE_KEYS.find(
			(feature) => off.has(feature) && (BOT_FEATURES[feature].screens ?? []).some((screen) => pathUnder(screen, path)),
		) ?? null
	);
}

/** Whether the overview's `key` belongs to a feature that is off. */
export function overviewIsOff(off: ReadonlySet<BotFeature>, key: FeatureKey): boolean {
	return BOT_FEATURE_KEYS.some((feature) => off.has(feature) && BOT_FEATURES[feature].overview?.includes(key) === true);
}
