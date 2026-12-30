import { PermissionsBitField } from "discord.js";
import {
	AFK,
	BOUNTIES,
	CONTRACT,
	DAY_MS,
	ECONOMY,
	ECONOMY_COOLDOWNS,
	HOUR_MS,
	LEVELLING,
	FISHING_SPOTS,
	GOAL,
	HEIST_GEAR,
	LUCK,
	MINUTE_MS,
	PET_TRIPS,
	PETS,
	QUESTS,
	STARTER_ROD_USES,
	TICKET,
} from "@config/constants";
import { instanceConfig } from "@config/instance";
import { ANSWER_EVERY_MS } from "@lib/autoResponders/autoResponders.util";
import { CATCH_SETS } from "@lib/economy/collection.util";
import { contractReward } from "@lib/economy/contracts.util";
import { BAG_STACKS, BAIT_PER_FIND, CATCHES, findTool } from "@lib/economy/gathering.util";
import { ALL_PETS } from "@lib/economy/pets.util";
import { ACHIEVEMENTS } from "@lib/economy/quests.util";
import { styleOdds } from "@lib/economy/robbery.util";
import { formatDurationLong, formatNumber, humanisePermission } from "@lib/format/format.util";
import { POLL_LIMITS } from "@lib/polls/polls.constants";
import { REMINDER_LIMITS } from "@lib/reminders/reminders.constants";
import { SCHEDULE_TIMING } from "@lib/scheduledMessages/scheduledMessages.constants";
import { MAKE_PAUSE_MS } from "@lib/tempVoice/tempVoice.constants";
import {
	DEFAULT_TUNING,
	AUTO_RESPONDER_LIMITS,
	BIRTHDAY_LIMITS,
	DIRECTORY_LIMITS,
	GIVEAWAY_LIMITS,
	INVITE_PERMISSIONS,
	LEVEL_LIMITS,
	LOTTERY_LIMITS,
	RAID_LIMITS,
	ROLE_MENU_LIMITS,
	SCHEDULE_LIMITS,
	SETTINGS_LIMITS,
	SHOP_ROLE_LIMITS,
	STARBOARD_LIMITS,
	STICKY_LIMITS,
	TEMP_VOICE_LIMITS,
	TREASURE_DEFAULTS,
	TREASURE_LIMITS,
	WELCOME_LIMITS,
} from "@testify/shared";

/** Every number an article quotes, read from the code, so an article cannot state a limit the bot no longer has. */
export const FACTS: Readonly<Record<string, string>> = {
	// Read when an article is filled, because the host's config is loaded after this module is.
	get "prefix.default"(): string {
		return instanceConfig().defaultPrefix;
	},
	"prefix.maxLength": formatNumber(SETTINGS_LIMITS.maxPrefix),
	"invite.permissions": new PermissionsBitField(BigInt(INVITE_PERMISSIONS))
		.toArray()
		.map((name) => humanisePermission(name))
		.join(", "),

	"economy.startingWallet": formatNumber(ECONOMY.startingWallet),
	"economy.dailyBase": formatNumber(ECONOMY.dailyBase),
	"economy.dailyStreakBonus": formatNumber(ECONOMY.dailyStreakBonus),
	"economy.dailyStreakCap": formatNumber(ECONOMY.dailyStreakCap),
	"economy.dailyMax": formatNumber(ECONOMY.dailyBase + ECONOMY.dailyStreakCap * ECONOMY.dailyStreakBonus),
	"economy.workMin": formatNumber(ECONOMY.workMinPay),
	"economy.workMax": formatNumber(ECONOMY.workMaxPay),
	"economy.begMax": formatNumber(ECONOMY.begMax),
	"economy.begWealthLine": formatNumber(ECONOMY.begWealthLine),
	"economy.jobShiftsPerLevel": formatNumber(ECONOMY.jobShiftsPerLevel),
	"economy.jobLevelCap": formatNumber(ECONOMY.jobLevelCap),
	"economy.heistChanceMin": `${String(Math.round((ECONOMY.heistBaseChance + ECONOMY.heistMinPlayers * ECONOMY.heistChancePerMember) * 100))}%`,
	"economy.heistChanceMax": `${String(Math.round(ECONOMY.heistChanceCap * 100))}%`,
	"heist.gearPoints": String(Math.round(HEIST_GEAR.bonus * 100)),
	"heist.gearShare": `${String(Math.round(HEIST_GEAR.potShare * 100))}%`,
	"economy.heistPayMin": `${String(ECONOMY.heistPayMin)}×`,
	"economy.heistPayMax": `${String(ECONOMY.heistPayMax)}×`,
	"economy.sellBack": `${String(Math.round(ECONOMY.sellBackShare * 100))}%`,
	"economy.passiveWindow": formatDurationLong(ECONOMY.passiveWindowMs),
	"pets.cheapest": formatNumber(Math.min(...ALL_PETS.map((pet) => pet.price))),
	"pets.dearest": formatNumber(Math.max(...ALL_PETS.map((pet) => pet.price))),
	"pets.boostMin": `${String(PETS.boostMin)}%`,
	"pets.boostMax": `${String(PETS.boostMax)}%`,
	"pets.heistCommon": `${String(Math.round(PETS.heistBonus.Common * 1000) / 10)} points`,
	"pets.heistLegendary": `${String(Math.round(PETS.heistBonus.Legendary * 1000) / 10)} points`,
	"pets.heistCap": `${String(Math.round(PETS.heistChanceCap * 100))}%`,
	"pets.finder": `${String(Math.round(PETS.finderChance * 100))}%`,
	"pets.guard": `${String(Math.round(PETS.guardShare * 100))}%`,
	"pets.swift": `${String(Math.round(PETS.swiftShare * 100))}%`,
	"pets.generous": `${String(Math.round(PETS.generousShare * 100))}%`,
	"pets.allowanceMax": formatNumber(Math.max(...ALL_PETS.map((pet) => pet.allowance))),
	"pets.decay": String(PETS.decayPerHour),
	"pets.careFull": `${String(PETS.careFull)}%`,
	"pets.careNone": `${String(PETS.careNone)}%`,
	"pets.tripAway": formatDurationLong(PET_TRIPS.awayMs),
	"pets.tripEvery": formatDurationLong(PET_TRIPS.everyMs),
	"pets.tripBait": String(PET_TRIPS.bait),
	"quests.starterCasts": String(STARTER_ROD_USES),
	"quests.perDay": String(QUESTS.perDay),
	"quests.bonus": formatNumber(QUESTS.allDoneBonus),
	"quests.prestigeShare": `${String(Math.round(QUESTS.prestigeShare * 100))}%`,
	"quests.prestigeMax": String(QUESTS.prestigeMax),
	"quests.prestigeFirst": formatNumber(QUESTS.prestigeStep),
	"quests.achievements": String(ACHIEVEMENTS.length),
	"bounty.min": formatNumber(BOUNTIES.minAmount),
	"bounty.targetWorth": formatNumber(BOUNTIES.minTargetWorth),
	"bounty.every": formatDurationLong(BOUNTIES.raidEveryMs),
	"bounty.crewMin": String(BOUNTIES.minCrew),
	"bounty.crewMax": String(BOUNTIES.maxCrew),
	"bounty.window": formatDurationLong(BOUNTIES.joinWindowMs),
	"bounty.base": `${String(Math.round(BOUNTIES.baseChance * 100))}%`,
	"bounty.perMember": `${String(Math.round(BOUNTIES.perMember * 100))} points`,
	"bounty.cap": `${String(Math.round(BOUNTIES.chanceCap * 100))}%`,
	"bounty.takeMin": `${String(Math.round(BOUNTIES.takeMin * 100))}%`,
	"bounty.takeMax": `${String(Math.round(BOUNTIES.takeMax * 100))}%`,
	"bounty.takeCap": `${String(BOUNTIES.takeCap)}×`,
	"bounty.stake": `${String(Math.round(BOUNTIES.stakeShare * 100))}%`,
	"bounty.minStake": formatNumber(BOUNTIES.minStake),
	"bounty.fee": `${String(Math.round(BOUNTIES.refundFee * 100))}%`,
	"bounty.lockPrice": formatNumber(BOUNTIES.vaultLockPrice),
	"bounty.maxLocks": String(BOUNTIES.maxVaultLocks),
	"spots.ticket": formatNumber(FISHING_SPOTS.boatTicket),
	"gather.rodUses": formatNumber(findTool("fishing_rod")?.uses ?? 0),
	"gather.carbonUses": formatNumber(findTool("carbon_rod")?.uses ?? 0),
	"gather.rifleUses": formatNumber(findTool("hunting_rifle")?.uses ?? 0),
	"gather.bagStacks": formatNumber(BAG_STACKS),
	"goal.minTrips": formatNumber(GOAL.minTrips),
	"goal.reward": formatNumber(GOAL.reward),
	"contract.days": String(CONTRACT.days),
	"contract.limit": `${String(CONTRACT.limit * 100)}%`,
	"contract.expertAt": String(CONTRACT.expertAt),
	"contract.minActions": String(CONTRACT.minActions),
	"contract.perPerson": formatNumber(CONTRACT.perPerson),
	"contract.most": formatNumber(contractReward(CONTRACT.mostPeople)),
	"contract.bait": String(CONTRACT.bait),
	"contract.leastPeople": String(CONTRACT.leastPeople),
	"luck.cap": formatNumber(LUCK.cap),
	"luck.smoothie": formatNumber(LUCK.smoothie.luck),
	"luck.smoothieUses": formatNumber(LUCK.smoothie.uses),
	"luck.smoothiePrice": formatNumber(LUCK.smoothie.price),
	"luck.collection": formatNumber(CATCH_SETS.reduce((sum, set) => sum + set.luck, 0)),
	"gather.catches": formatNumber(CATCHES.length),
	"gather.baitPerFind": formatNumber(BAIT_PER_FIND),
	"economy.robChance": `${String(Math.round(ECONOMY.robSuccessChance * 100))}%`,
	"economy.robFine": `${String(Math.round(ECONOMY.robFinePercent * 100))}%`,
	"economy.robQuickChance": `${String(Math.round(styleOdds("quick").chance * 100))}%`,
	"economy.robBigChance": `${String(Math.round(styleOdds("big").chance * 100))}%`,
	"economy.robBigStake": formatNumber(ECONOMY.robBigStake),
	"economy.revengeChance": `${String(Math.round(ECONOMY.revengeChance * 100))}%`,
	"economy.revengeTime": formatDurationLong(ECONOMY.revengeMs),
	"economy.robMinWallet": formatNumber(ECONOMY.robMinTargetWallet),
	"economy.heistMin": formatNumber(ECONOMY.heistMinPlayers),
	"economy.heistMax": formatNumber(ECONOMY.heistMaxPlayers),
	"economy.heistJoin": formatDurationLong(ECONOMY.heistJoinWindowMs),
	"economy.inventoryMax": formatNumber(ECONOMY.maxInventorySize),
	"economy.shopRolesMax": formatNumber(SHOP_ROLE_LIMITS.max),

	"cooldown.daily": formatDurationLong(ECONOMY_COOLDOWNS.daily),
	"cooldown.work": formatDurationLong(ECONOMY_COOLDOWNS.work),
	"cooldown.rob": formatDurationLong(ECONOMY_COOLDOWNS.rob),
	"cooldown.heist": formatDurationLong(ECONOMY_COOLDOWNS.heist),
	"cooldown.beg": formatDurationLong(ECONOMY_COOLDOWNS.beg),
	"cooldown.fish": formatDurationLong(ECONOMY_COOLDOWNS.fish),
	"cooldown.hunt": formatDurationLong(ECONOMY_COOLDOWNS.hunt),
	"cooldown.scout": formatDurationLong(ECONOMY_COOLDOWNS.scout),

	"levelling.xpMin": formatNumber(LEVELLING.xpPerMessageMin),
	"levelling.xpMax": formatNumber(LEVELLING.xpPerMessageMax),
	"levelling.xpCooldown": formatDurationLong(LEVELLING.messageCooldownMs),
	"levelling.xpForLevel1": formatNumber(LEVELLING.xpForLevel(1)),
	"levelling.xpForLevel5": formatNumber(LEVELLING.xpForLevel(5)),
	"levelling.xpForLevel10": formatNumber(LEVELLING.xpForLevel(10)),
	"levelling.maxBoosts": formatNumber(LEVEL_LIMITS.maxBoosts),
	"levelling.maxMultiplier": formatNumber(LEVEL_LIMITS.maxMultiplier),
	"levelling.maxRewards": formatNumber(LEVEL_LIMITS.maxRewards),
	"levelling.maxRewardLevel": formatNumber(LEVEL_LIMITS.maxRewardLevel),
	"levelling.maxIgnoredChannels": formatNumber(LEVEL_LIMITS.maxIgnoredChannels),
	"levelling.maxIgnoredRoles": formatNumber(LEVEL_LIMITS.maxIgnoredRoles),
	"levelling.voiceXpPerMinute": formatNumber(LEVELLING.voiceXpPerMinute),

	"welcome.maxMessage": formatNumber(WELCOME_LIMITS.maxMessage),
	"welcome.maxBackgroundMb": `${String(WELCOME_LIMITS.maxBackgroundBytes / (1024 * 1024))} MB`,

	"sticky.minCap": formatNumber(STICKY_LIMITS.minCap),
	"sticky.maxCap": formatNumber(STICKY_LIMITS.maxCap),
	"sticky.maxPerServer": formatNumber(STICKY_LIMITS.maxPerGuild),

	"giveaway.maxWinners": formatNumber(GIVEAWAY_LIMITS.maxWinners),
	"giveaway.minDuration": formatDurationLong(GIVEAWAY_LIMITS.minDurationMs),
	"giveaway.maxDuration": formatDurationLong(GIVEAWAY_LIMITS.maxDurationMs),
	"giveaway.maxAhead": formatDurationLong(GIVEAWAY_LIMITS.maxAheadDays * DAY_MS),
	"giveaway.maxOpen": formatNumber(GIVEAWAY_LIMITS.maxOpen),
	"giveaway.keepEntries": formatDurationLong(GIVEAWAY_LIMITS.keepEntriesDays * DAY_MS),

	"lottery.maxWinners": formatNumber(LOTTERY_LIMITS.maxWinners),
	"lottery.openPot": formatNumber(LOTTERY_LIMITS.openBasePool),

	"reminder.min": formatDurationLong(REMINDER_LIMITS.minMs),
	"reminder.max": formatDurationLong(REMINDER_LIMITS.maxMs),
	"reminder.maxActive": formatNumber(REMINDER_LIMITS.maxActive),

	"roleMenu.maxPerServer": formatNumber(ROLE_MENU_LIMITS.maxPerGuild),
	"roleMenu.maxRoles": formatNumber(ROLE_MENU_LIMITS.maxRoles),

	"starboard.minStars": formatNumber(STARBOARD_LIMITS.minThreshold),
	"starboard.maxStars": formatNumber(STARBOARD_LIMITS.maxThreshold),
	"starboard.defaultStars": formatNumber(STARBOARD_LIMITS.defaultThreshold),

	"tempVoice.maxPeople": formatNumber(TEMP_VOICE_LIMITS.maxUserLimit),
	"tempVoice.makePause": formatDurationLong(MAKE_PAUSE_MS),

	"treasure.minMessages": formatNumber(TREASURE_DEFAULTS.minMessages),
	"treasure.maxMessages": formatNumber(TREASURE_DEFAULTS.maxMessages),
	"treasure.minAmount": formatNumber(TREASURE_DEFAULTS.minAmount),
	"treasure.maxAmount": formatNumber(TREASURE_DEFAULTS.maxAmount),
	"treasure.cooldown": formatDurationLong(TREASURE_DEFAULTS.cooldownMs),
	"treasure.maxAmountLimit": formatNumber(TREASURE_LIMITS.maxAmount),
	"treasure.openAmount": formatNumber(TREASURE_LIMITS.openAmount),
	"economy.newAccountDailySend": formatNumber(DEFAULT_TUNING.newAccountSend),

	"ticket.closeDelay": formatDurationLong(TICKET.closeDelayMs),

	"poll.minAnswers": formatNumber(POLL_LIMITS.minAnswers),
	"poll.maxAnswers": formatNumber(POLL_LIMITS.maxAnswers),
	"poll.defaultDuration": formatDurationLong(POLL_LIMITS.defaultHours * HOUR_MS),
	"poll.maxDuration": formatDurationLong(POLL_LIMITS.maxHours * HOUR_MS),

	"afk.maxNote": formatNumber(AFK.maxNote),
	"afk.keep": formatDurationLong(AFK.keepDays * DAY_MS),
	"afk.noticeEvery": formatDurationLong(AFK.noticeEveryMs),

	"autoResponder.maxPerServer": formatNumber(AUTO_RESPONDER_LIMITS.maxPerGuild),
	"autoResponder.pause": formatDurationLong(ANSWER_EVERY_MS),

	"schedule.maxPerServer": formatNumber(SCHEDULE_LIMITS.maxPerGuild),
	"schedule.lateBy": formatDurationLong(SCHEDULE_TIMING.lateByMs),
	"schedule.maxAhead": formatDurationLong(SCHEDULE_LIMITS.maxAheadDays * DAY_MS),

	"birthday.maxMessage": formatNumber(BIRTHDAY_LIMITS.maxMessage),

	"raid.maxAccountAge": formatDurationLong(RAID_LIMITS.maxAccountAgeMinutes * MINUTE_MS),
	"raid.alertEvery": formatDurationLong(RAID_LIMITS.alertEveryMinutes * MINUTE_MS),

	"directory.maxBatch": formatNumber(DIRECTORY_LIMITS.maxBatch),
};

const FACT = /\{fact:([a-zA-Z0-9.]+)\}/g;

export function unknownFacts(text: string): string[] {
	return [...text.matchAll(FACT)].map((match) => match[1] ?? "").filter((key) => FACTS[key] === undefined);
}

export function fillFacts(text: string): string {
	return text.replace(FACT, (whole, key: string) => FACTS[key] ?? whole);
}
