import { answers, type EconomyPage, list, each, word, capital, n, pageTop, pct, table, wait } from "./text";
import { ECONOMY, ECONOMY_COOLDOWNS, type EconomyCooldownKey, HOUR_MS, PETS, QUESTS } from "@config/constants";
import { expectedValue, scoutExpectedCoins, TOOLS } from "@lib/economy/gathering.util";
import { heistChance, shiftPay } from "@lib/economy/rewards.util";
import { findJob, findShopItem, HOUSES } from "@lib/economy/shop.util";
import { atPace, atRate, DEFAULT_TUNING, LOTTERY_LIMITS, TREASURE_LIMITS, TUNING_RATES } from "@testify/shared";

/** Page one of the guide: where to begin, every wait, the questions people ask most, and what an owner can change. */

const EARNING = "economy/earning.md";
const GATHERING = "economy/gathering.md";
const TOGETHER = "economy/together.md";

function startHere(): string {
	const doctor = findJob("doctor")!;
	const driver = findJob("delivery_driver")!;
	const programmer = findJob("programmer")!;
	const laptop = findShopItem("laptop")!;
	const rod = findShopItem("fishing_rod")!;
	const home = HOUSES[0]!;
	return [
		"## Start here",
		"Everything runs on **mesos**, and every server has its own economy. This is all you need for your first day, and `/quests first-steps` gives you a small reward for each part of it:",
		[
			`1. **Type \`/daily\`.** It opens your account with ${n(ECONOMY.startingWallet)} mesos and pays your first daily on top. Come back every day and it pays more.`,
			`2. **Get a job.** Open \`/shop\`, choose **Jobs** and take ${driver.name}. It is free. Then \`/work\` ${each(ECONOMY_COOLDOWNS.work)}.`,
			"3. **Look around.** `/gather scout` needs no tools and pays a little each time.",
			"4. **Keep it safe.** `/bank deposit all` puts your mesos where robbers cannot reach.",
			"5. **Claim your quests.** `/quests` has a few small jobs a day that pay extra.",
		].join("\n"),
		"**What to save for**, in order:",
		[
			`1. A ${laptop.name} (${n(laptop.price)}), which lets you become a ${programmer.name} and earn ${n(programmer.basePay)} a shift, then a ${doctor.name} on ${n(doctor.basePay)} once you have worked ${n(doctor.shifts ?? 0)} shifts.`,
			`2. A ${rod.name} (${n(rod.price)}), for something to do between shifts.`,
			`3. Any pet. It adds to nearly everything you earn.`,
			`4. A ${home.name} (${n(home.price)}), which pays you every hour.`,
		].join("\n"),
		"Not sure what you can do right now? `/economy today` shows it with a button for each, and `/economy stats` shows how you are doing.",
	].join("\n\n");
}

function topics(): string {
	return [
		"## Every topic",
		list(
			`**[Earning and spending](${EARNING})**: [daily and begging](${EARNING}#daily-and-begging), [jobs](${EARNING}#jobs), [bank and robbing](${EARNING}#bank-and-robbing), [property](${EARNING}#property), [the shop](${EARNING}#the-shop)`,
			`**[Gathering and pets](${GATHERING})**: [fishing](${GATHERING}#fishing), [hunting](${GATHERING}#hunting), [scouting](${GATHERING}#scouting), [luck](${GATHERING}#luck), [pets](${GATHERING}#pets)`,
			`**[Together and long-term](${TOGETHER})**: [heists](${TOGETHER}#heists), [bounties](${TOGETHER}#bounties), [quests and the weekly goal](${TOGETHER}#quests-and-the-weekly-goal), [prestige](${TOGETHER}#prestige), [the lottery](${TOGETHER}#the-lottery)`,
		),
		"Each topic starts in plain words, then answers what people ask, and ends with **nerdy details**: the exact odds, the sums and a worked example. Skip those if numbers are not your thing.",
	].join("\n\n");
}

function questions(): string {
	return [
		"## Questions and answers",
		answers([
			[
				"What should I buy first?",
				`A Laptop, because it more than doubles what a shift pays. The [jobs](${EARNING}#jobs) topic has the sums.`,
			],
			[
				"Can I lose money in the bank?",
				`Not your own, to a robber. A [bounty raid](${TOGETHER}#bounties) reaches a rich member's bank, and somebody you robbed can take their money back from yours.`,
			],
			[
				"Why did my pet stop helping?",
				`It is hungry or bored. Feed it and walk it and it helps again straight away. See [pets](${GATHERING}#pets).`,
			],
			[
				"Is a bigger crew always better?",
				`Yes. ${capital(word(ECONOMY.heistMinPlayers))} people win a heist ${pct(heistChance(ECONOMY.heistMinPlayers))} of the time and ${word(ECONOMY.heistMaxPlayers)} win ${pct(heistChance(ECONOMY.heistMaxPlayers))}. See [heists](${TOGETHER}#heists).`,
			],
			[
				"Why has my hourly income stopped?",
				`You have been away for ${wait(ECONOMY.passiveWindowMs)}. Use any economy command and it starts again. See [property](${EARNING}#property).`,
			],
			["Do my mesos work in other servers?", "No. Each server has its own economy, and you start fresh in each."],
			[
				"Can I give mesos to a friend?",
				`Yes, with \`/transfer\`. It comes out of your wallet, and nothing is taken off it. In its first week, an account can send ${n(DEFAULT_TUNING.newAccountSend)} mesos a day, unless your server changed that.`,
			],
			[
				"Is there gambling?",
				"No. There are no casino games. The lottery is the nearest thing, and it only runs if your server sets it up.",
			],
			[
				"Can I start again from nothing?",
				`\`/economy delete\` closes your account, after showing you what you would lose. If you want something for it, [prestige](${TOGETHER}#prestige) instead.`,
			],
		]),
	].join("\n\n");
}

const COOLDOWN_NAMES: Record<EconomyCooldownKey, string> = {
	daily: "`/daily`",
	work: "`/work`",
	rob: "`/rob`",
	heist: "`/heist`",
	beg: "`/beg`",
	fish: "`/gather fish`",
	hunt: "`/gather hunt`",
	scout: "`/gather scout`",
};

function nerdy(): string {
	const perHour = (amount: number, key: EconomyCooldownKey): string => n((amount * HOUR_MS) / ECONOMY_COOLDOWNS[key]);
	const row = (name: string, amount: number, key: EconomyCooldownKey): string[] => [
		name,
		n(amount),
		wait(ECONOMY_COOLDOWNS[key]),
		perHour(amount, key),
	];
	const doctor = findJob("doctor")!;
	const top = ECONOMY.jobLevelCap;
	return [
		"## Nerdy details",
		"### How long everything takes",
		table(
			["Command", "Wait"],
			(Object.keys(ECONOMY_COOLDOWNS) as EconomyCooldownKey[]).map((key) => [
				COOLDOWN_NAMES[key],
				wait(ECONOMY_COOLDOWNS[key]),
			]),
		),
		"### What pays best",
		"On average, with no pet, no prestige and the cost of wearing out a tool taken off. An hour means doing it every single time it is ready.",
		table(
			["What you do", "Each time", "Every", "An hour"],
			[
				row("Beg", (ECONOMY.begMin + ECONOMY.begMax) / 2, "beg"),
				row("Scout", scoutExpectedCoins("safe"), "scout"),
				...TOOLS.flatMap((tool) => {
					const item = findShopItem(tool.itemId);
					if (item === undefined) return [];
					return [
						row(
							`${tool.activity === "fish" ? "Fish" : "Hunt"} with a ${item.name}`,
							expectedValue(tool.table) - item.price / tool.uses,
							tool.activity,
						),
					];
				}),
				row(`Work as a ${doctor.name}, level 0`, shiftPay(doctor.basePay, 0, 100).pay, "work"),
				row(`Work as a ${doctor.name}, level ${String(top)}`, shiftPay(doctor.basePay, top, 100).pay, "work"),
			],
			[1, 3],
		),
		`A pet can add up to ${pct(PETS.boostMax / 100)} to all of these but begging, and prestige up to ${pct(QUESTS.prestigeShare * QUESTS.prestigeMax)}.`,
	].join("\n\n");
}

function owners(): string {
	const doctor = findJob("doctor")!;
	const [low, high] = [TUNING_RATES[0], TUNING_RATES[TUNING_RATES.length - 1]!];
	return [
		"## For server owners",
		"You do not have to set anything up. The economy works from the moment the bot joins, on the numbers in this guide. If you want it faster, slower, kinder or meaner, open `/economy settings` or the **Economy settings** page on the dashboard. Both need **Manage Server**.",
		`### Rates\n\nEach one goes from ${pct(low / 100)} to ${pct(high / 100)} of the bot's own numbers.`,
		table(
			["Rate", "What it changes"],
			[
				["Pay", "`/daily`, `/work` and `/beg`"],
				["Cooldowns", "Every wait. Lower is faster"],
				["Passive income", "What houses, businesses and the rarest pets pay each hour"],
				["Gathering", "What fishing, hunting and scouting pay"],
				["Pet strength", "Everything a pet does, including in a heist"],
				["Quests", "What quests, achievements and the weekly goal pay"],
				["XP", "What a message earns towards a level. It has nothing to do with mesos"],
			],
		),
		`**Worked example.** Set **Pay** to 150% and a ${doctor.name}'s shift goes from ${n(doctor.basePay)} to ${n(atRate(doctor.basePay, 150))}. Set **Cooldowns** to 50% as well and they can work ${each(atPace(ECONOMY_COOLDOWNS.work, 50))} instead of ${each(ECONOMY_COOLDOWNS.work)}, so together that is three times the money. Prices never change, so go gently and change one thing at a time.`,
		"### Switches",
		list(
			"**Robbing** off stops `/rob`, and bounties with it.",
			"**Bounties** off stops only bounties.",
			"**New accounts start with** sets what a newcomer gets.",
		),
		"### Everything else you can run",
		table(
			["Command", "What it is for", "Who can"],
			[
				["`/economy server`", "How much money there is, and how the weekly goal is going", "Everybody"],
				["`/economy shop-role`", "Sell a role in the shop", "Manage Roles"],
				[
					"`/lottery setup`",
					"Start a lottery",
					`Manage Server. Administrator for a starting pot above ${n(LOTTERY_LIMITS.openBasePool)} mesos`,
				],
				[
					"`/treasure configure`",
					"Hide mesos in chat",
					`Manage Server. Administrator for drops above ${n(TREASURE_LIMITS.openAmount)} mesos`,
				],
				["`/give currency`", "Give a member mesos", "Administrator"],
				["`/reset user`", "Wipe one member's economy", "Administrator"],
				["`/reset server`", "Wipe everybody's. There is no way back", "Administrator"],
			],
		),
	].join("\n\n");
}

export function guidePage(): EconomyPage {
	const intro =
		"How to earn mesos, keep them and spend them. Every number in this guide is read from the bot itself, so it is what the bot does today.";
	return {
		slug: "economy",
		file: "docs/economy.md",
		markdown: [
			pageTop("The economy guide", intro, [
				"Start here",
				"Every topic",
				"Questions and answers",
				"Nerdy details",
				"For server owners",
			]),
			startHere(),
			topics(),
			questions(),
			nerdy(),
			owners(),
		].join("\n\n"),
	};
}
