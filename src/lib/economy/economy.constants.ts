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

export const LOTTERY_ID = "lottery";

/** Feeding and walking from `/pet view`. */
export const PET_PANEL_ID = "pet";

export const SHOP_ID = "shop";

export const SHOP_SECTIONS = ["items", "houses", "businesses", "jobs", "pets", "titles", "styles", "roles"] as const;

export const PET_RARITIES = ["common", "uncommon", "rare", "epic", "legendary"] as const;

/** The manager's panel behind `/economy settings`. */
export const TUNING_PANEL_ID = "tuning";

/** The question behind `/economy delete`. */
export const CLOSE_ACCOUNT_ID = "closeacct";

/** Today's quests, the achievements and prestige, behind `/quests`. */
export const QUESTS_PANEL_ID = "quests";

export const QUEST_TABS = ["today", "goal", "badges", "prestige"] as const;
