import { BOUNTIES, ECONOMY, ECONOMY_COOLDOWNS, type EconomyCooldownKey, PETS, QUESTS } from "@config/constants";
import { raidChance } from "@lib/economy/bounty.util";
import {
	CATCHES,
	expectedValue,
	type LootTable,
	LOOT_TABLES,
	SCOUT_PLACES,
	scoutExpectedCoins,
	type ScoutRisk,
	TOOLS,
} from "@lib/economy/gathering.util";
import { PERK_TEXT, perksOf } from "@lib/economy/petEffects.util";
import { ALL_PETS } from "@lib/economy/pets.util";
import { ACHIEVEMENTS, prestigeCost, QUEST_POOL } from "@lib/economy/quests.util";
import { heistChance } from "@lib/economy/rewards.util";
import { BUSINESSES, HOUSES, JOBS, SHOP_ITEMS } from "@lib/economy/shop.util";
import { formatDurationLong, formatNumber } from "@lib/format/format.util";
import { TUNING_RATES } from "@testify/shared";

/** docs/economy.md: the economy's changes in plain words, then every number, read from the code. */

const n = (value: number): string => formatNumber(Math.round(value));
const pct = (share: number): string => `${String(Math.round(share * 1000) / 10)}%`;
const wait = (ms: number): string => formatDurationLong(ms);

function table(head: readonly string[], rows: readonly (readonly string[])[], right: readonly number[] = []): string[] {
	const align = head.map((_, index) => (right.includes(index) ? "---:" : "---"));
	return [`| ${head.join(" | ")} |`, `| ${align.join(" | ")} |`, ...rows.map((row) => `| ${row.join(" | ")} |`)];
}

/** An id written back as the name it had before the furry renames: `golden_retriever` is Golden Retriever. */
function oldName(id: string): string {
	return id
		.split("_")
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
}

const COOLDOWN_NAMES: Record<EconomyCooldownKey, string> = {
	daily: "`/daily`",
	work: "`/work`",
	rob: "`/rob`",
	heist: "`/heist` (each member)",
	beg: "`/beg`",
	fish: "`/gather fish`",
	hunt: "`/gather hunt`",
	scout: "`/gather scout`",
};

const TOOL_NAMES: Record<LootTable, string> = { rod: "Fishing Rod", carbon: "Carbon Rod", rifle: "Hunting Rifle" };

function plainView(): string[] {
	return [
		"## The short version",
		"",
		"### For players",
		"",
		"- **Nobody lost anything.** Every balance, item, pet and property was kept. Bank Upgrades, which never did",
		`  anything, were refunded at ${n(ECONOMY.bankUpgradeRefund)} each into your bank.`,
		"- **Fishing and hunting finally pay.** Rods and rifles wear out over many uses instead of breaking on the first,",
		"  catches go into a bag, and you sell them when you like. `/gather fish`, `/gather hunt`, `/gather scout`,",
		"  `/gather bag` and `/gather sell`.",
		"- **Scouting is new.** No tool needed: pick one of three places and see what turns up, sometimes a Padlock or bait.",
		`- **Jobs level up.** Every ${String(ECONOMY.jobShiftsPerLevel)} shifts raise your job level, up to`,
		`  ${String(ECONOMY.jobLevelCap)}, and each level adds 10% to your pay.`,
		`- **Begging is for getting started.** It stops paying once your wallet and bank pass ${n(ECONOMY.begWealthLine)}.`,
		"- **Pets earn their keep.** A well-kept pet adds to your work, gathering and scouting pay, rarer pets bring",
		"  perks, the rarest pay an allowance, and every pet helps your heist crew. A pet you neglect fades out gradually.",
		"- **Pets have furry names now.** Same pets underneath, so nothing you own changed. The list is below.",
		"- **Properties pay while you play.** Houses and businesses pay for a day after your last economy command, then",
		"  wait for you to come back. Their hourly rates are lower and they sell back for",
		`  ${pct(ECONOMY.sellBackShare)} of the price, or the whole price for ${wait(ECONOMY.fullSellBackMs)} after the`,
		"  update if you bought before it.",
		"- **Heists are fairer.** Still the best thing to do together, but a full crew no longer prints money.",
		`- **Quests.** \`/quests\` gives you ${String(QUESTS.perDay)} quests a day, ${String(ACHIEVEMENTS.length)}`,
		"  achievements to earn, and prestige: trade your money and properties for a boost that lasts for good.",
		"- **Bounties.** Put money on a rich member with `/bounty place`, then raid their bank with a crew using",
		"  `/bounty raid`. A Vault Lock from the shop stops a raid if the target presses it in time.",
		"- **The casino is gone.** Any stake it was still holding was paid back.",
		"- **Moved commands.** `/deposit` and `/withdraw` are now `/bank deposit` and `/bank withdraw`, and",
		"  `/cooldowns` is `/economy cooldowns`. The old prefix forms still work.",
		"",
		"### For server owners",
		"",
		"`/economy settings` and the dashboard's **Economy settings** page now scale more than pay. Each rate goes from a",
		"quarter to three times the bot's own numbers, and a server that changes nothing plays by the numbers below:",
		"",
		"- **Pay**: `/daily`, `/work` and `/beg`.",
		"- **Cooldowns**: how long every economy cooldown lasts.",
		"- **Passive income**: houses, businesses and pet allowances.",
		"- **Gathering**: fishing, hunting and scouting.",
		"- **Pet strength**: every pet boost, perk, heist bonus and allowance.",
		"- **Quests**: what quests and achievements pay.",
		"- **Bounties**: a switch of its own, on by default. Bounties are off whenever robbing is.",
		"",
	];
}

function nerdView(): string[] {
	const lines: string[] = [
		"## The nerd view",
		"",
		"Every number on this page is read from the code by",
		"`npm run docs:economy`, so it is what the bot does today.",
		"",
	];

	lines.push("### Cooldowns", "");
	lines.push(
		...table(
			["Command", "Cooldown"],
			(Object.keys(ECONOMY_COOLDOWNS) as EconomyCooldownKey[]).map((key) => [
				COOLDOWN_NAMES[key],
				wait(ECONOMY_COOLDOWNS[key]),
			]),
		),
		"",
	);

	lines.push("### Pay", "");
	lines.push(
		...table(
			["Source", "Pays"],
			[
				["New account", `${n(ECONOMY.startingWallet)} in the wallet`],
				[
					"`/daily`",
					`${n(ECONOMY.dailyBase)} + ${n(ECONOMY.dailyStreakBonus)} a streak day, up to ${String(ECONOMY.dailyStreakCap)} days (${n(ECONOMY.dailyBase + ECONOMY.dailyStreakBonus * ECONOMY.dailyStreakCap)})`,
				],
				[
					"`/beg`",
					`${n(ECONOMY.begMin)}–${n(ECONOMY.begMax)}, nothing at ${n(ECONOMY.begWealthLine)} net worth or more`,
				],
				[
					"`/rob`",
					`${pct(ECONOMY.robSuccessChance)} to succeed; caught, you pay a ${pct(ECONOMY.robFinePercent)} fine`,
				],
			],
		),
		"",
	);

	lines.push(
		"### Jobs",
		"",
		`Pay rises 10% a level. One level per ${String(ECONOMY.jobShiftsPerLevel)} shifts, up to ${String(ECONOMY.jobLevelCap)}.`,
		"",
	);
	lines.push(
		...table(
			["Job", "Needs", "Level 0", `Level ${String(ECONOMY.jobLevelCap)}`],
			JOBS.map((job) => [
				`${job.emoji} ${job.name}`,
				job.requirements.length > 0 ? job.requirements.map(oldName).join(", ") : "—",
				n(job.basePay),
				n(job.basePay * (1 + 0.1 * ECONOMY.jobLevelCap)),
			]),
			[2, 3],
		),
		"",
	);

	lines.push(
		"### Tools and catches",
		"",
		"Expected value is one use before the server's gathering rate. Bait leaves junk out.",
		"",
	);
	lines.push(
		...table(
			["Tool", "Price", "Uses", "Per use", "Per use with bait", "Pays back after"],
			TOOLS.map((tool) => {
				const item = SHOP_ITEMS.find((entry) => entry.id === tool.itemId);
				const price = item?.price ?? 0;
				const each = expectedValue(tool.table);
				return [
					TOOL_NAMES[tool.table],
					n(price),
					n(tool.uses),
					n(each),
					n(expectedValue(tool.table, true)),
					`${n(Math.ceil(price / each))} uses`,
				];
			}),
			[1, 2, 3, 4],
		),
		"",
	);
	for (const key of Object.keys(LOOT_TABLES) as LootTable[]) {
		const rows = LOOT_TABLES[key];
		const total = rows.reduce((sum, row) => sum + row.weight, 0);
		lines.push(`**${TOOL_NAMES[key]}**`, "");
		lines.push(
			...table(
				["Catch", "Rarity", "Chance", "Sells for"],
				rows.map((row) => {
					const found = CATCHES.find((entry) => entry.id === row.id);
					return [
						`${found?.emoji ?? ""} ${found?.name ?? row.id}`,
						found?.rarity ?? "",
						pct(row.weight / total),
						n(found?.price ?? 0),
					];
				}),
				[2, 3],
			),
			"",
		);
	}

	const risks: ScoutRisk[] = ["safe", "steady", "wild"];
	lines.push("### Scouting", "", "Every risk pays about the same on average; a wilder place swings further.", "");
	lines.push(
		...table(
			["Risk", "Places", "Average mesos"],
			risks.map((risk) => [
				risk,
				SCOUT_PLACES.filter((place) => place.risk === risk)
					.map((place) => place.name)
					.join(", "),
				n(scoutExpectedCoins(risk)),
			]),
			[2],
		),
		"",
	);

	lines.push(
		"### Properties",
		"",
		`Passive income lands for ${wait(ECONOMY.passiveWindowMs)} after the owner's last economy command. A sale returns ${pct(ECONOMY.sellBackShare)}.`,
		"",
	);
	lines.push(
		...table(
			["Property", "Price", "Per hour", "Pays back in", "Sells back for"],
			[...HOUSES, ...BUSINESSES].map((place) => [
				`${place.emoji} ${place.name}`,
				n(place.price),
				n(place.income),
				`${String(Math.round((place.price / place.income / 24) * 10) / 10)} days`,
				n(place.price * ECONOMY.sellBackShare),
			]),
			[1, 2, 3, 4],
		),
		"",
	);

	lines.push(
		"### Pets",
		"",
		`A pet gives its whole effect at ${String(PETS.careFull)} care and nothing at ${String(PETS.careNone)}, in a straight line between. Care is the lower of happiness and fullness, which fall ${String(PETS.decayPerHour)} points an hour.`,
		"",
	);
	lines.push(
		...table(
			["Pet", "Was", "Rarity", "Price", "Boost", "Food", "Allowance/h", "Heist", "Perks"],
			ALL_PETS.map((pet) => [
				`${pet.emoji} ${pet.name}`,
				oldName(pet.id),
				pet.rarity,
				n(pet.price),
				`${String(pet.boost)}%`,
				n(pet.feedCost),
				pet.allowance > 0 ? n(pet.allowance) : "—",
				`+${String(Math.round(PETS.heistBonus[pet.rarity] * 1000) / 10)} points`,
				perksOf(pet.rarity)
					.map((perk) => PERK_TEXT[perk].name)
					.join(", ") || "—",
			]),
			[3, 4, 5, 6],
		),
		"",
		...table(
			["Perk", "Does", "Size"],
			[
				["Finder", PERK_TEXT.finder.does, pct(PETS.finderChance)],
				["Guard", PERK_TEXT.guard.does, `${pct(PETS.guardShare)} of a robbery`],
				["Swift", PERK_TEXT.swift.does, `${pct(PETS.swiftShare)} shorter`],
				["Generous", PERK_TEXT.generous.does, `${pct(PETS.generousShare)} more`],
			],
		),
		"",
	);

	const crews = [2, 3, 4, 5];
	lines.push(
		"### Heists",
		"",
		`Each member puts in the same stake. A win pays ${String(ECONOMY.heistPayMin)}–${String(ECONOMY.heistPayMax)}× it back; pets add to the odds, up to ${pct(PETS.heistChanceCap)}.`,
		"",
	);
	lines.push(
		...table(
			["Crew", "Chance without pets"],
			crews.map((size) => [String(size), pct(heistChance(size))]),
			[1],
		),
		"",
	);

	lines.push(
		"### Bounties",
		"",
		...table(
			["Rule", "Value"],
			[
				["Least bounty", n(BOUNTIES.minAmount)],
				["Target must be worth", n(BOUNTIES.minTargetWorth)],
				["Raids on one member", `once every ${wait(BOUNTIES.raidEveryMs)}`],
				["Crew", `${String(BOUNTIES.minCrew)}–${String(BOUNTIES.maxCrew)}, ${wait(BOUNTIES.joinWindowMs)} to join`],
				["Stake each", `${pct(BOUNTIES.stakeShare)} of the wallet, at least ${n(BOUNTIES.minStake)}`],
				[
					"Win",
					`${pct(BOUNTIES.takeMin)}–${pct(BOUNTIES.takeMax)} of the bank, at most ${String(BOUNTIES.takeCap)}× the pot, plus the pot`,
				],
				["Loss", `stakes to the target; the pot back to its posters less ${pct(BOUNTIES.refundFee)}`],
				["Guard pet", `takes ${pct(PETS.guardShare * BOUNTIES.guardOddsPerShare)} off the crew's chance`],
				["Vault Lock", `${n(BOUNTIES.vaultLockPrice)}, hold up to ${String(BOUNTIES.maxVaultLocks)}`],
			],
		),
		"",
		...table(
			["Crew", "Chance without pets"],
			crews.map((size) => [String(size), pct(raidChance(size, [], 0))]),
			[1],
		),
		"",
	);

	lines.push(
		"### Quests",
		"",
		`${String(QUESTS.perDay)} a day, picked from what you can do. Claiming all of them pays ${n(QUESTS.allDoneBonus)} more.`,
		"",
	);
	lines.push(
		...table(
			["Quest", "Reward"],
			QUEST_POOL.map((quest) => [quest.text, n(quest.reward)]),
			[1],
		),
		"",
	);
	lines.push(
		...table(
			["Achievement", "For", "Reward"],
			ACHIEVEMENTS.map((entry) => [entry.name, entry.text, n(entry.reward)]),
			[2],
		),
		"",
	);
	lines.push(
		"### Prestige",
		"",
		`Each prestige adds ${pct(QUESTS.prestigeShare)} to work, the daily and gathering, up to ${String(QUESTS.prestigeMax)} times. It resets your wallet, bank, house and businesses.`,
		"",
		...table(
			["Prestige", "Net worth needed", "Boost after"],
			Array.from({ length: QUESTS.prestigeMax }, (_, level) => [
				String(level + 1),
				n(prestigeCost(level)),
				pct(QUESTS.prestigeShare * (level + 1)),
			]),
			[1, 2],
		),
		"",
	);

	lines.push(
		"### Server rates",
		"",
		`Each is one of ${TUNING_RATES.map((rate) => `${String(rate)}%`).join(", ")}. A cooldown rate of 50% halves every wait.`,
		"",
	);
	return lines;
}

export function economyDoc(): string {
	return [
		"# 💰 The economy",
		"",
		"What changed in the Stage 7 rebalance, in plain words first and then every number. Set it in your server with",
		"`/economy settings` or on the dashboard.",
		"",
		...plainView(),
		...nerdView(),
	].join("\n");
}
