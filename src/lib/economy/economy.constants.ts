export const BALANCE_PANEL_ID = "balance";

/** `/economy stats` and the cooldowns it flips to. */
export const STATS_PANEL_ID = "ecostats";

export const MONEY_PANEL_ID = "money";

export const INVENTORY_PANEL_ID = "inv";

/** The bag of catches, the collection log and the scouting choice. */
export const GATHER_PANEL_ID = "gather";

export const BOARD_KINDS = ["economy", "levels"] as const;

export const LEADERBOARD_ID = "board";

export const HEIST_ID = "heist";
export const BOUNTY_ID = "bounty";

/** Choosing how to rob somebody, and getting it back. */
export const ROB_ID = "rob";

export const LOTTERY_ID = "lottery";

/** Feeding and walking from `/pet view`. */
export const PET_PANEL_ID = "pet";

export const SHOP_ID = "shop";

export const WORK_ID = "work";

/** The buttons on somebody's tools, for a repair kit. */
export const REPAIR_ID = "repair";

/** What an account with no job has stored as its job. */
export const NO_JOB = "Unemployed";

/** The front page and every list in the shop. The names travel in buttons already posted, so none is ever renamed. */
export const SHOP_SECTIONS = [
	"home",
	"items",
	"houses",
	"businesses",
	"jobs",
	"pets",
	"titles",
	"styles",
	"roles",
] as const;

/** What the shop's menu and `/shop` offer; property and looks hold two lists each. */
export const SHOP_PARTS = ["items", "property", "jobs", "pets", "looks", "roles"] as const;

/** How many of an item its page sells in one press, beside one at a time. */
export const SHOP_BULK = [5, 10] as const;

export const PET_RARITIES = ["common", "uncommon", "rare", "epic", "legendary"] as const;

/** The manager's panel behind `/economy settings`. */
export const TUNING_PANEL_ID = "tuning";

/** The question behind `/economy delete`. */
export const CLOSE_ACCOUNT_ID = "closeacct";

/** Today's quests, the achievements and prestige, behind `/quests`. */
export const QUESTS_PANEL_ID = "quests";

export const QUEST_TABS = ["first", "today", "goal", "badges", "prestige"] as const;
