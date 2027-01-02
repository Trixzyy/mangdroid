export const SECOND_MS = 1_000;
export const MINUTE_MS = 60 * SECOND_MS;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;
export const WEEK_MS = 7 * DAY_MS;

export const ECONOMY_COOLDOWNS = {
	daily: DAY_MS,
	work: 3 * HOUR_MS,
	rob: HOUR_MS,
	heist: 3 * HOUR_MS,
	beg: 10 * MINUTE_MS,
	fish: 15 * MINUTE_MS,
	hunt: 30 * MINUTE_MS,
	scout: 20 * MINUTE_MS,
} as const;

/** The economy's money: its name and its icon, written once. */
export const CURRENCY = { singular: "meso", plural: "mesos", icon: "mesos" } as const;

export type EconomyCooldownKey = keyof typeof ECONOMY_COOLDOWNS;

export const ECONOMY = {
	startingWallet: 500,
	startingBank: 0,
	maxInventorySize: 50,
	dailyBase: 250,
	dailyStreakBonus: 50,
	dailyStreakCap: 30,
	workMinPay: 150,
	workMaxPay: 600,
	begMin: 10,
	begMax: 100,
	/** Wallet plus bank at which begging stops paying, so it stays a lifeline for new players. */
	begWealthLine: 25_000,
	jobShiftsPerLevel: 10,
	jobLevelCap: 10,
	robMinTargetWallet: 100,
	robSuccessChance: 0.4,
	robFinePercent: 0.15,
	/** What going big puts at risk, whatever the wallet holds. */
	robBigStake: 1000,
	/** How likely somebody who was robbed is to get their money back, and how long they have to try. */
	revengeChance: 0.6,
	revengeMs: DAY_MS,
	/** Robberies one member can still answer at once; the oldest makes room. */
	revengesKept: 5,
	heistMinPlayers: 2,
	heistMaxPlayers: 5,
	heistJoinWindowMs: 60 * SECOND_MS,
	/** A heist or raid still on record this long after its start was cut short, and its stakes go back. */
	leftBehindMs: 10 * MINUTE_MS,
	heistBaseChance: 0.3,
	heistChancePerMember: 0.07,
	heistChanceCap: 0.65,
	heistPayMin: 1.3,
	heistPayMax: 2.1,
	/** Passive income keeps landing for this long after the owner's last economy command, then waits for them. */
	passiveWindowMs: DAY_MS,
	/** What a house or business sells back for, as a share of its price. */
	sellBackShare: 0.6,
	/** After the rebalance, a property bought before it sells back in full for this long. */
	fullSellBackMs: 30 * DAY_MS,
	bankUpgradeRefund: 10_000,
	transferMin: 1,
	/** An account this young may send only so much a day, so a second account is a poor way to feed a first one. */
	newAccountMs: 7 * DAY_MS,
} as const;

/** What a pet does for its owner, all scaled by how well it is looked after and the server's pet strength. */
export const PETS = {
	boostMin: 3,
	boostMax: 30,
	boostBasePrice: 1000,
	boostTopPrice: 1_000_000,
	/** Roughly what a casual player earns a day from work and gathering, which the boost is a share of. */
	casualDailyEarnings: 3000,
	/** Food for a day costs this share of what the boost earns a casual player in that day. */
	feedShare: 0.1,
	feedMin: 25,
	decayPerHour: 2,
	/** Care at or above this gives the whole effect; at or below `careNone`, nothing. */
	careFull: 80,
	careNone: 20,
	/** Uncommon and up: the chance of an extra catch on a cast or a hunt. */
	finderChance: 0.15,
	/** Rare and up: the share of a robbery the pet stops. */
	guardShare: 0.25,
	/** Epic and up: how much shorter the gathering cooldowns are. */
	swiftShare: 0.1,
	/** Legendary: how much more the daily pays. */
	generousShare: 0.25,
	/** Percentage points each crew member's pet adds to a heist, by rarity. */
	heistBonus: { Common: 0.005, Uncommon: 0.01, Rare: 0.015, Epic: 0.02, Legendary: 0.03 },
	/** A heist's chance with pets never passes this, so even a perfect crew can lose. */
	heistChanceCap: 0.7,
} as const;

export const BOUNTIES = {
	/** The least one bounty can add to a pot, from the poster's wallet. */
	minAmount: 5000,
	/** Only members worth this much can be targeted, so new players never are. */
	minTargetWorth: 50_000,
	/** A member can be raided once in this long, win or lose. */
	raidEveryMs: 24 * 60 * 60 * 1000,
	minCrew: 2,
	maxCrew: 5,
	joinWindowMs: 60_000,
	baseChance: 0.35,
	perMember: 0.08,
	chanceCap: 0.75,
	/** A guard pet takes this much of its robbery share off the crew's chance: 10 points at the usual strength. */
	guardOddsPerShare: 0.4,
	/** A win takes between these shares of the target's bank and wallet together, at most `takeCap` times the pot. */
	takeMin: 0.1,
	takeMax: 0.15,
	takeCap: 3,
	/** Each raider puts this share of their wallet at risk, held from joining, and paid to the target on a loss. */
	stakeShare: 0.1,
	/** A raider needs at least this much in their wallet, so nobody joins with nothing to lose. */
	minStake: 1000,
	/** Taken from the pot when it goes back to the posters after a failed raid. */
	refundFee: 0.1,
	vaultLockPrice: 15_000,
	maxVaultLocks: 2,
} as const;

/** Gear a crew can buy for a heist, once, before it starts. */
export const HEIST_GEAR = {
	/** Added to the crew's chance, still inside `PETS.heistChanceCap`. */
	bonus: 0.03,
	/** Its price as a share of every stake put together. */
	potShare: 0.05,
} as const;

/** The very rare fourth place a scouting trip can turn up, and the pot its owner keeps. */
export const PLANTATION = {
	name: "Mango's Plantation",
	owner: "Mango",
	/** The share of scouting trips that offer it. */
	chance: 0.01,
	/** What a visit turns into; the rest of the time it is a haul. */
	robbedShare: 0.2,
	stashShare: 0.08,
	haulMin: 2500,
	haulMax: 6000,
	/** Mango takes this share of the wallet, never more than `takeCap`, and never the bank. */
	takeShare: 0.15,
	takeCap: 5000,
	/** Below this wallet he takes catches from the bag instead, so banking everything is no way round him. */
	poorWallet: 1000,
	/** A lucky visitor finds this share of the stash, never more than `findCap`. */
	findShare: 0.25,
	findCap: 25_000,
	/** With less than this in the stash, finding it pays an ordinary haul, which is then the better prize. */
	stashFloor: 10_000,
	/** Scouting trips that turn up one of his hiding places for certain, so its title never comes down to luck alone. */
	titleTrips: 50,
} as const;

/** A pet's trips: one a day, to one of three places. Nothing is lost by leaving one, or by never sending it. */
export const PET_TRIPS = {
	awayMs: 4 * HOUR_MS,
	/** The lock shop is open one day in this many, and the town square on all the others. */
	padlockEvery: 3,
	/** What a well-kept pet brings on average; a part of one is the chance of one more. */
	hauls: {
		padlocks: { Common: 1, Uncommon: 1.2, Rare: 1.4, Epic: 1.7, Legendary: 2 },
		mesos: { Common: 300, Uncommon: 450, Rare: 650, Epic: 900, Legendary: 1_300 },
		bait: { Common: 6, Uncommon: 8, Rare: 11, Epic: 14, Legendary: 18 },
		hunt: { Common: 1, Uncommon: 1.3, Rare: 1.7, Epic: 2.3, Legendary: 3.2 },
		fish: { Common: 1.5, Uncommon: 2, Rare: 3, Epic: 4, Legendary: 5.5 },
		smoothies: { Common: 1.4, Uncommon: 1.8, Rare: 2.5, Epic: 3.5, Legendary: 5 },
	},
} as const;

/** Luck makes uncommon and better catches likelier: their weight is multiplied by `1 + luck / 100`. */
export const LUCK = {
	/** However many things add luck, it never counts for more than this. */
	cap: 50,
	smoothie: { luck: 20, uses: 10, price: 250 },
	goldenMango: { luck: 40, uses: 25 },
	/** The most uses of one drink that can be waiting at once. */
	maxUses: 100,
} as const;

export const QUESTS = {
	perDay: 3,
	/** Paid once all of the day's quests are claimed. */
	allDoneBonus: 500,
	/** Every prestige adds this share to work, the daily, gathering, property and daily quests, up to `prestigeMax` times. */
	prestigeShare: 0.05,
	prestigeMax: 10,
	/** Net worth needed for the first prestige; each one after needs this much more. */
	prestigeStep: 500_000,
	/** Feeding or walking counts towards quests only when the meter had dropped below this, so it cannot be spammed. */
	careBelow: 90,
} as const;

/** What a shift's task can add to its pay, how long it waits, and what working in one profession leads to. */
export const CAREERS = {
	taskMs: 10 * MINUTE_MS,
	/** Taking another job is once in this long. */
	changeMs: 24 * HOUR_MS,
	/** Shifts in a profession before its second kind of task joins in. */
	secondKindAt: 25,
	/** As shares of the shift: a sure tip, or a bigger one on the toss of a coin, or bait. */
	road: { sure: 0.15, risky: 0.4, chance: 0.5, bait: 2 },
	/** What a right answer adds, as a share of the shift. */
	right: { van: 0.2, bug: 0.75, output: 0.75, remedy: 0.1, course: 0.1 },
	/** What a Ranger brings back: catches rolled on a tool's table, sold like any other. */
	patrol: { river: 2, forest: 1 },
	/** Bait a Mechanic is thanked with for finding the fault. */
	faultBait: 2,
} as const;

/** A Mechanic's repair kits. A tool gets back at most as many uses over its life as it had when new. */
export const KITS = {
	held: 3,
	/** Uses one kit gives back, by what the tool is for. */
	gives: { fish: 10, hunt: 3 },
} as const;

/** What improving a business twice costs and does. Two pay for themselves in time; the Restaurant's and Tech Company's do not. */
export const FACILITIES = {
	/** How early one shift in any 24 hours may start. */
	coffee_shop: { prices: [15_000, 30_000], minutes: [30, 60] },
	/** Off the shop's Items and nothing else. */
	supermarket: { prices: [15_000, 30_000], off: [0.1, 0.2] },
	/** The share of a pet's food still paid. */
	restaurant: { prices: [10_000, 20_000], pays: [0.5, 0] },
	/** Daily quests that can be swapped. */
	tech_company: { prices: [50_000, 100_000], swaps: [1, 2] },
} as const;

/** The boat to the deep sea: what a ticket costs and how long it lasts. */
export const FISHING_SPOTS = { boatTicket: 1_500, boatMs: 24 * HOUR_MS } as const;

/** Casts in the rod a newcomer is given for taking their first job; no shop sells or mends one. */
export const STARTER_ROD_USES = 15;

/** Town contracts: a job for the whole server that ordinary play fills. */
export const CONTRACT = {
	days: 3,
	/** Each part is this share of what the server did in an average stretch as long, over `historyDays`. */
	share: 0.6,
	historyDays: 14,
	/** The smallest each part can be. Multiples of four, like every size. */
	least: { work: 12, fish: 12, hunt: 8, scout: 12, quest: 4 },
	/** One account fills at most this share of a part, so four people have to take part. */
	limit: 0.25,
	/** Fewer people than this in `historyDays` and no contract opens. */
	leastPeople: 4,
	/** Shifts in one of a contract's two jobs before somebody's help counts double. */
	expertAt: 25,
	/** What counts as having helped. */
	minActions: 3,
	/** Everybody who helped is paid this for each person who did, up to `mostPeople` of them. */
	perPerson: 500,
	mostPeople: 15,
	bait: 5,
} as const;

/** The week after a server's economy starts again, and the titles for being there; none is ever given at another time. */
export const OPENING = {
	lastsMs: 7 * DAY_MS,
	returningTitle: "old_money",
	firstWeekTitle: "day_one",
} as const;

/** The server's shared goal for a week: everybody's fishing, hunting and scouting counted together. */
export const GOAL = {
	/** The smallest goal, which a handful of regulars can reach. */
	minTarget: 100,
	/** Each week asks for this much of the trips made the week before. */
	growth: 1.1,
	/** Trips of their own somebody needs that week to claim a share. */
	minTrips: 10,
	/** Paid to each of them, at the server's quest rate. */
	reward: 1_000,
} as const;

export const LEVELLING = {
	xpPerMessageMin: 5,
	xpPerMessageMax: 15,
	messageCooldownMs: 60 * SECOND_MS,
	/** Passive XP awarded once per qualifying minute of voice time. */
	voiceXpPerMinute: 3,
	/** XP required to reach `level` from zero. */
	xpForLevel: (level: number): number => level * level * 100,
} as const;

export const INTERVALS = {
	presenceRotationMs: 30 * SECOND_MS,
	lotteryCheckMs: MINUTE_MS,
	insightsFlushMs: MINUTE_MS,
	commandLogFlushMs: 5 * SECOND_MS,
	softbanCheckMs: MINUTE_MS,
	reminderCheckMs: 30 * SECOND_MS,
	scheduledMessageCheckMs: 30 * SECOND_MS,
	birthdayCheckMs: HOUR_MS,
	voiceXpMs: MINUTE_MS,
	tempVoiceSweepMs: 10 * MINUTE_MS,
	fixedStatsRefreshMs: 5 * MINUTE_MS,
	/** Payouts are made on the clock's hour; this is how soon after it the job notices. */
	passiveIncomeMs: MINUTE_MS,
	/** How long what an account did waits on it before it is added to the server's daily totals. */
	economyTotalsMs: 10 * SECOND_MS,
	/** How often the bot looks for a server whose day is over and not yet counted. */
	economySnapshotMs: 10 * MINUTE_MS,
	/** How soon into a new hour each server's total is counted for the live economy page. */
	economyPulseMs: 5 * MINUTE_MS,
} as const;

export const CACHE = {
	guildSettingsTtlMs: 5 * MINUTE_MS,
	guildSettingsMaxEntries: 5_000,
	blacklistTtlMs: MINUTE_MS,
	/** How long a command waits for its server's theme before drawing in the host's. */
	themeReadMs: 750,
} as const;

export const INTERACTION = {
	/** Discord drops an interaction nobody answered within three seconds, so the bot answers for a handler by two. */
	autoDeferMs: 2_000,
	/** An acknowledgement later than this, counted from Discord's own clock, is logged as slow. */
	slowAckMs: 2_500,
} as const;

export const LIMITS = {
	/** Discord hard limits. */
	customIdLength: 100,
	messageContent: 2_000,
	embedDescription: 4_096,
	embedFieldValue: 1_024,
	embedTitle: 256,
	/** Title, description, fields, author and footer together. */
	embedTotal: 6_000,
	bulkDeleteMax: 100,
	bulkDeleteMin: 1,
	externalApiTimeoutMs: 10 * SECOND_MS,
} as const;

export const TICKET = {
	namePrefix: "ticket-",
	closeDelayMs: 5 * SECOND_MS,
	/** People and roles added on top of the opener and the staff role; also a select menu's cap. */
	maxAdded: 25,
} as const;

export { TREASURE_DEFAULTS } from "@testify/shared";

export const COUNTING_DEFAULT_MAX = 1_000_000;

export const ANALYTICS = {
	/** What the owner's list of servers counts commands and dashboard use over. */
	defaultWindowDays: 30,
} as const;

/** How long the record of who changed what, on the dashboard or with a command, is kept. */
export const AUDIT = { retentionDays: 90 } as const;

export const AFK = {
	maxNote: 100,
	/** A note its member never came back to clear is deleted after this many days. */
	keepDays: 30,
	/** How often one channel is told that the same member is away. */
	noticeEveryMs: MINUTE_MS,
	/** How long the notice stays up before it tidies itself away. */
	noticeShowsMs: 30 * SECOND_MS,
} as const;
