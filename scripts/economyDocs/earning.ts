import { type EconomyPage, list, each, n, pageTop, pct, petAt, RATES_NOTE, table, topic, wait } from "./text";
import { CAREERS, ECONOMY, ECONOMY_COOLDOWNS, FACILITIES, PETS, QUESTS } from "@config/constants";
import { COSMETICS } from "@lib/economy/cosmetics.util";
import { FACILITY_TEXT, type FacilityOwner } from "@lib/economy/facilities.util";
import { boosted } from "@lib/economy/petEffects.util";
import { dailyPay, sellBack, shiftPay } from "@lib/economy/rewards.util";
import {
	ROBBERY_SCENES,
	ROBBERY_STYLE_NAMES,
	ROBBERY_STYLES,
	type SceneRule,
	styleOdds,
} from "@lib/economy/robbery.util";
import { BUSINESSES, findJob, findShopItem, HOUSES, JOBS, SHOP_ITEMS } from "@lib/economy/shop.util";
import { TREASURE_DEFAULTS } from "@testify/shared";

/** Page two of the guide: the everyday ways to earn, keep and spend mesos. */

const DOCTOR = findJob("doctor")!;
const DRIVER = findJob("delivery_driver")!;
const RANGER = findJob("ranger")!;
const LAPTOP = findShopItem("laptop")!;

function daily(): string {
	const cap = ECONOMY.dailyStreakCap;
	const month = Array.from({ length: cap }, (_, index) => dailyPay(index + 1, 100)).reduce((sum, pay) => sum + pay, 0);
	return topic({
		title: "Daily and begging",
		plain: [
			`\`/daily\` is free money, once ${each(ECONOMY_COOLDOWNS.daily)}. It pays a little more each day you come back, up to ${String(cap)} days in a row.`,
			`\`/beg\` is for when you have nothing at all. It pays small change ${each(ECONOMY_COOLDOWNS.beg)}, and stops once you have ${n(ECONOMY.begWealthLine)} mesos altogether.`,
			"Some servers also turn on **treasure**: now and then, a message in chat turns out to have mesos under it. There is nothing to press. It goes straight into the wallet of whoever sent it.",
		],
		questions: [
			[
				"Do I lose my streak if I miss a day?",
				`Only if you leave it for ${wait(ECONOMY_COOLDOWNS.daily * 2)} or more since your last claim. Then it starts again from day 1.`,
			],
			[
				"Why did begging stop paying?",
				`Your wallet and bank together passed ${n(ECONOMY.begWealthLine)}. You are too rich to beg. Well done.`,
			],
		],
		nerdy: [
			`The daily pays ${n(ECONOMY.dailyBase)}, plus ${n(ECONOMY.dailyStreakBonus)} for each day of the streak. Day 1 pays ${n(dailyPay(1, 100))}, day 7 pays ${n(dailyPay(7, 100))}, and day ${String(cap)} and every day after it pays ${n(dailyPay(cap, 100))}. A full ${String(cap)} days comes to ${n(month)}.`,
			`Begging pays anything from ${n(ECONOMY.begMin)} to ${n(ECONOMY.begMax)}, so ${n((ECONOMY.begMin + ECONOMY.begMax) / 2)} on average.`,
			`Treasure is set by each server. Out of the box it turns up every ${n(TREASURE_DEFAULTS.minMessages)} to ${n(TREASURE_DEFAULTS.maxMessages)} messages, never twice within ${wait(TREASURE_DEFAULTS.cooldownMs)}, and holds ${n(TREASURE_DEFAULTS.minAmount)} to ${n(TREASURE_DEFAULTS.maxAmount)} mesos.`,
		],
	});
}

function jobs(): string {
	const example = shiftPay(DOCTOR.basePay, 5, 100);
	const pet = petAt("dog", 100);
	const shifts = Math.ceil(LAPTOP.price / (DOCTOR.basePay - DRIVER.basePay));
	return topic({
		title: "Jobs",
		plain: [
			`\`/work\` pays for one shift, and you can work again after ${wait(ECONOMY_COOLDOWNS.work)}. Without a job you do odd jobs, so take a real one from the **Jobs** section of \`/shop\`. Jobs are free to take.`,
			`Your job level goes up as you work, every ${String(ECONOMY.jobShiftsPerLevel)} shifts, and each level adds 10% to your pay.`,
			`Some jobs bring a small **task** with a shift: choose a road, find a bug or match a remedy. Your pay is yours either way. The task only adds to it, and it waits ten minutes.`,
		],
		questions: [
			[
				"Which job should I take?",
				`${DRIVER.name}, straight away, since it needs nothing. Then buy a ${LAPTOP.name} and become a Programmer, and a ${DOCTOR.name} once you have worked ${n(DOCTOR.shifts ?? 0)} shifts in any job. The ${LAPTOP.name} costs ${n(LAPTOP.price)}, and a ${DOCTOR.name}'s better pay earns that back in ${String(shifts)} shifts.`,
			],
			["Do I lose my level if I change job?", "No. Your level is yours, whichever job you do."],
			["How often can I change jobs?", "Once a day. The shifts you have done in a job stay counted when you leave it."],
			["Does the laptop wear out?", "No. Buy it once and keep it."],
		],
		nerdy: [
			table(
				["Job", "Needs", "A shift at level 0", `At level ${String(ECONOMY.jobLevelCap)}`],
				[
					[
						"Odd jobs",
						"Nothing",
						`${n(ECONOMY.workMinPay)} to ${n(ECONOMY.workMaxPay)}`,
						`${n(shiftPay(ECONOMY.workMinPay, ECONOMY.jobLevelCap, 100).pay)} to ${n(shiftPay(ECONOMY.workMaxPay, ECONOMY.jobLevelCap, 100).pay)}`,
					],
					...JOBS.filter((job) => job.retired !== true).map((job) => [
						`${job.emoji} ${job.name}`,
						[
							...job.requirements.map((id) => findShopItem(id)?.name ?? id),
							...(job.anyOf === undefined ? [] : [job.anyOf.words]),
							...(job.shifts === undefined ? [] : [`${n(job.shifts)} shifts`]),
						].join(" and ") || "Nothing",
						n(job.basePay),
						n(shiftPay(job.basePay, ECONOMY.jobLevelCap, 100).pay),
					]),
				],
				[2, 3],
			),
			`One level for every ${String(ECONOMY.jobShiftsPerLevel)} shifts, up to level ${String(ECONOMY.jobLevelCap)}. A pet's boost and any prestige are added together, then put on top.`,
			table(
				["Job", "Its task", "What it adds to the shift"],
				[
					[
						DRIVER.name,
						"Choose a road",
						`${pct(CAREERS.road.sure)} for sure, ${pct(CAREERS.road.risky)} half of the time, or ${n(CAREERS.road.bait)} bait`,
					],
					["Programmer", "Find the wrong line", `${pct(CAREERS.right.bug)} if you are right`],
					[
						RANGER.name,
						"Choose the river or the forest",
						`${n(CAREERS.patrol.river)} fish, or ${n(CAREERS.patrol.forest)} animal`,
					],
					["Mechanic", "Nothing to answer", "A repair kit"],
					[DOCTOR.name, "Match a remedy", `${pct(CAREERS.right.remedy)} if you are right`],
				],
			),
			`After ${n(CAREERS.secondKindAt)} shifts in a job, half of its tasks are of a second kind, worth about the same. 10, 25 and 50 shifts in a job each earn a title.`,
			`**Worked example.** A level 5 ${DOCTOR.name} earns ${n(example.base)} and ${n(example.bonus)} for the level, which is ${n(example.pay)}. A well-kept ${pet.species.name} adds ${pct(pet.boost / 100)} and one prestige adds ${pct(QUESTS.prestigeShare)}, so the shift pays **${n(boosted(example.pay, pet, 1))}**.`,
		],
	});
}

const SCENE_NAMES: Record<SceneRule["scene"], string> = {
	pickpocket: "A quick pickpocket",
	clean: "A clean getaway",
	jackpot: "Jackpot",
	scraps: "Loose change",
	caught: "Caught and fined",
	fought: "They fight back",
	dog: "Chased by a dog",
	slipped: "You slip up",
	dropped: "You drop it",
};

function sceneResult({ take, fine, toTarget }: SceneRule): string {
	if (take !== undefined) return `You take ${pct(take[0])} to ${pct(take[1])} of their wallet`;
	if (fine === undefined) return "Nothing happens";
	return `You lose ${pct(fine)} of your wallet${toTarget === true ? ", and they get it" : ""}`;
}

function bank(): string {
	const wins = ROBBERY_SCENES.filter((rule) => rule.success);
	const weight = wins.reduce((sum, rule) => sum + rule.weight, 0);
	const share = wins.reduce((sum, { take = [0, 0], ...rule }) => sum + (rule.weight * (take[0] + take[1])) / 2, 0);
	const lost = ROBBERY_SCENES.reduce((sum, rule) => sum + (rule.weight * (rule.fine ?? 0)) / 100, 0);
	const average = share / weight;
	const target = 5000;
	const big = styleOdds("big");
	const bigTake = (big.take[0] + big.take[1]) / 2;
	const padlock = findShopItem("padlock")!;
	return topic({
		title: "Bank and robbing",
		plain: [
			"Your mesos are in two places. The **wallet** is what you spend from, and what robbers go for. The **bank** is where you keep the rest.",
			"`/bank deposit all` puts everything away. `/bank withdraw` takes it out again. Both are free, and you can do them as often as you like.",
			`\`/rob\` tries to take some of another member's wallet, once ${each(ECONOMY_COOLDOWNS.rob)}. You choose how: a **Quick grab** that takes little and costs nothing, a **Normal** try, or **Go big** for about half of what they carry, with ${n(ECONOMY.robBigStake)} of yours at risk. If you are robbed, you get one try at taking it back.`,
		],
		questions: [
			[
				"Can I lose money in the bank?",
				"Not your own money, to `/rob`. Two things can reach a bank: a [bounty raid](together.md#bounties), if you are rich enough for somebody to put a bounty on you, and somebody taking back exactly what you stole from them.",
			],
			[
				"How do I stop people robbing me?",
				`Bank your mesos. If you like to carry them, buy a ${padlock.name} for ${n(padlock.price)}: it stops one robbery, then breaks. A Guard pet stops part of every robbery.`,
			],
			[
				"Somebody robbed me. What can I do?",
				`Press **Get it back** on the message that told you. You have one try within ${wait(ECONOMY.revengeMs)}, it works ${pct(ECONOMY.revengeChance)} of the time and failing costs nothing. Hiding the money in a bank does not help them, and they cannot answer it in turn.`,
			],
			[
				"Which way of robbing is best?",
				`**Quick grab** when you have a lot on you, since it never costs anything. **Normal** when your own wallet is almost empty, since a fine is a share of what you carry. **Go big** only pays off over time against somebody carrying more than about ${n((ECONOMY.robBigStake * (1 - big.chance)) / (big.chance * bigTake))}.`,
			],
			[
				"Why can't I rob somebody?",
				`They need at least ${n(ECONOMY.robMinTargetWallet)} in their wallet. Some servers turn robbing off altogether.`,
			],
		],
		nerdy: [
			table(
				["Way", "Chance", "Takes", "If it fails"],
				ROBBERY_STYLE_NAMES.map((style) => {
					const { chance, take, fine } = styleOdds(style);
					const { label, stake } = ROBBERY_STYLES[style];
					return [
						label,
						pct(chance),
						`${pct(take[0])} to ${pct(take[1])} of their wallet`,
						stake > 0 ? `${n(stake)} from your wallet` : fine > 0 ? `up to ${pct(fine)} of your wallet` : "nothing",
					];
				}),
				[1],
			),
			`A **Normal** robbery works **${pct(ECONOMY.robSuccessChance)}** of the time. This is everything that can happen in one:`,
			table(
				["What happens", "Chance", "Result"],
				ROBBERY_SCENES.map((rule) => [SCENE_NAMES[rule.scene], pct(rule.weight / 100), sceneResult(rule)]),
				[1],
			),
			`**Worked example.** You rob somebody the normal way who carries ${n(target)}. When it works you take ${pct(average)} on average, about ${n(target * average)}. Over many tries that is ${n(target * average * ECONOMY.robSuccessChance)} a try. The fines average ${pct(lost)} of your own wallet a try, so carrying more than about ${n((target * average * ECONOMY.robSuccessChance) / lost)} yourself makes it a losing game.`,
			`A Guard pet at full care stops ${pct(PETS.guardShare)} of what would have been taken.`,
		],
	});
}

const IMPROVED: Record<FacilityOwner, string> = {
	coffee_shop: "Only if you work several times a day. Once a day, it gains you nothing",
	supermarket: "If you often buy tools",
	restaurant: "For convenience: it saves less than it costs",
	tech_company: "For convenience: it saves less than it costs",
};

function improvements(): string {
	const rows = (Object.keys(FACILITIES) as FacilityOwner[]).map((id) => {
		const [first, second] = FACILITIES[id].prices;
		const business = BUSINESSES.find((entry) => entry.id === id)!;
		const { does } = FACILITY_TEXT[id];
		return [`${business.emoji} ${business.name}`, does[0], n(first), does[1], n(second), IMPROVED[id]];
	});
	return [
		"**Improving a business.** Four businesses can be improved twice, on their page in the shop. An improvement goes when you sell the business or take a prestige, and nothing comes back for it.",
		table(["Business", "First", "Price", "Then", "Price", "Worth it?"], rows, [2, 4]),
	].join("\n\n");
}

function property(): string {
	const places = [...HOUSES, ...BUSINESSES];
	const cafe = BUSINESSES[0]!;
	const day = (cafe.income * ECONOMY.passiveWindowMs) / 3_600_000;
	const back = sellBack(cafe.price, null, null, 0).refund;
	return topic({
		title: "Property",
		plain: [
			"Houses and businesses pay you every hour, on the hour, straight into your bank. You can own one house, and one of each business. Buy them in `/shop`.",
			`They pay while you are around. After ${wait(ECONOMY.passiveWindowMs)} without an economy command they stop and wait for you, and start again when you come back.`,
		],
		questions: [
			[
				"Why has my income stopped?",
				`You have not used an economy command for ${wait(ECONOMY.passiveWindowMs)}. Use any of them, such as \`/daily\`, and it carries on from the next hour.`,
			],
			[
				"Should I buy a small one now or save for a big one?",
				"Buy the small one. The cheaper ones earn their price back sooner, and what they pay helps you save.",
			],
			[
				"Can I sell one?",
				`Yes, for ${pct(ECONOMY.sellBackShare)} of its price. You have to sell your house before you can move to a bigger one.`,
			],
		],
		nerdy: [
			table(
				["Property", "Price", "An hour", "A day", "Pays for itself in", "Sells for"],
				places.map((place) => [
					`${place.emoji} ${place.name}`,
					n(place.price),
					n(place.income),
					n(place.income * 24),
					`${String(Math.round((place.price / place.income / 24) * 10) / 10)} days`,
					n(sellBack(place.price, null, null, 0).refund),
				]),
				[1, 2, 3, 4, 5],
			),
			improvements(),
			`**Worked example.** A ${cafe.name} costs ${n(cafe.price)} and pays ${n(cafe.income)} an hour. Play once a day and it never stops, so it makes ${n(day)} a day. Sell it after 10 days and you have had ${n(day * 10)} from it and get ${n(back)} back, ${n(Math.abs(day * 10 + back - cafe.price))} ${day * 10 + back >= cafe.price ? "more" : "less"} than you paid.`,
		],
	});
}

function shop(): string {
	const looks = COSMETICS.filter((entry) => entry.price !== undefined);
	return topic({
		title: "The shop",
		plain: [
			"`/shop` sells everything, and takes it from your wallet. If the money is in your bank, take it out first.",
			list(
				"**Items**: tools for fishing and hunting, locks, a laptop and a smoothie.",
				"**Houses** and **Businesses**: they pay you every hour. See [Property](#property).",
				"**Jobs**: free. See [Jobs](#jobs).",
				"**Pets**: see [Pets](gathering.md#pets).",
				"**Looks**: a title and a colour for your profile, just for show.",
				"**Roles**: any roles your server sells.",
			),
			"What you own is in `/inventory`, with a **Use** button beside anything you can use.",
		],
		questions: [
			[
				"What should I buy first?",
				`A ${LAPTOP.name}, for the better job. Then a Fishing Rod, for something to do between shifts. Then a cheap pet or a Small Apartment.`,
			],
			[
				"Do titles and colours do anything?",
				"No. They never change what you earn. Some titles cannot be bought at all.",
			],
			[
				"Can I sell things back?",
				"Houses, businesses and pets, for part of what they cost. Not items, titles or colours.",
			],
		],
		nerdy: [
			table(
				["Item", "Price", "What it does"],
				SHOP_ITEMS.map((item) => [`${item.emoji} ${item.name}`, n(item.price), item.description]),
				[1],
			),
			table(
				["For show", "Kind", "Price"],
				looks.map((entry) => [entry.name, entry.slot === "title" ? "Title" : "Style", n(entry.price ?? 0)]),
				[2],
			),
			`You can carry ${n(ECONOMY.maxInventorySize)} items. A pet that is rehomed gives back half its price.`,
		],
	});
}

export function earningPage(): EconomyPage {
	const intro = `The everyday part of the economy: how to get mesos, keep them, and what to spend them on. ${RATES_NOTE} Back to [the economy guide](../economy.md).`;
	const topics = ["Daily and begging", "Jobs", "Bank and robbing", "Property", "The shop"];
	return {
		slug: "economy-earning",
		file: "docs/economy/earning.md",
		markdown: [pageTop("Earning and spending", intro, topics), daily(), jobs(), bank(), property(), shop()].join(
			"\n\n",
		),
	};
}
