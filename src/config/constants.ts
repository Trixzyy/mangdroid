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
	heistMinPlayers: 2,
	heistMaxPlayers: 5,
	heistJoinWindowMs: 60 * SECOND_MS,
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
	embedDescription: 4_096,
	embedFieldValue: 1_024,
	embedTitle: 256,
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
