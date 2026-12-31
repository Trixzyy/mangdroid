import {
	anchor,
	answers,
	economyPage,
	type EconomyPage,
	list,
	each,
	word,
	capital,
	n,
	PAGES,
	pct,
	table,
	wait,
} from "./text";
import { ECONOMY, ECONOMY_COOLDOWNS, type EconomyCooldownKey, HOUR_MS, PETS, QUESTS } from "@config/constants";
import { expectedValue, scoutExpectedCoins, TOOLS } from "@lib/economy/gathering.util";
import { heistChance, shiftPay } from "@lib/economy/rewards.util";
import { findJob, findShopItem, HOUSES } from "@lib/economy/shop.util";
import { DEFAULT_TUNING } from "@testify/shared";

/** Where the guide begins: a first day, a way to every topic, the questions people ask most, and every wait. */

const EARNING = "economy/earning.md";
const SPENDING = "economy/spending.md";
const PETS_PAGE = "economy/pets.md";
const GOALS = "economy/goals.md";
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
		"Not sure what you can do right now? `/economy cooldowns` lists it, and `/economy stats` shows how you are doing.",
	].join("\n\n");
}

function topics(): string {
	const here = PAGES.filter((page) => page.slug !== "economy").map((page) => {
		const file = page.file.replace("docs/", "");
		const links = page.topics.map(
			(name) => `[${name.charAt(0).toLowerCase()}${name.slice(1)}](${file}#${anchor(name)})`,
		);
		return `**[${page.title}](${file})**: ${links.join(", ")}`;
	});
	return [
		"## Every topic",
		list(...here),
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
				`It is hungry or bored. Feed it and walk it and it helps again straight away. See [pets](${PETS_PAGE}#looking-after-your-pet).`,
			],
			[
				"Is a bigger crew always better?",
				`Yes. ${capital(word(ECONOMY.heistMinPlayers))} people win a heist ${pct(heistChance(ECONOMY.heistMinPlayers))} of the time and ${word(ECONOMY.heistMaxPlayers)} win ${pct(heistChance(ECONOMY.heistMaxPlayers))}. See [heists](${TOGETHER}#heists).`,
			],
			[
				"Why has my hourly income stopped?",
				`You have been away for ${wait(ECONOMY.passiveWindowMs)}. Use any economy command and it starts again. See [property](${SPENDING}#property).`,
			],
			[
				"Somebody robbed me. Can I get it back?",
				`You have one try. Press **Get it back** on the message that told you. See [bank and robbing](${SPENDING}#bank-and-robbing).`,
			],
			[
				"My rod is nearly broken. Do I have to buy a new one?",
				`Not if somebody repairs it. A Mechanic's repair kit gives it more casts. See [repairing tools](${EARNING}#repairing-tools).`,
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
				`\`/economy delete\` closes your account, after showing you what you would lose. If you want something for it, [prestige](${GOALS}#prestige) instead.`,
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

export function guidePage(): EconomyPage {
	return economyPage("economy", [startHere(), topics(), questions(), nerdy()]);
}
