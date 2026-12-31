import { capital, economyPage, type EconomyPage, each, n, pct, petAt, table, topic, wait, word } from "./text";
import { CAREERS, ECONOMY, ECONOMY_COOLDOWNS, KITS, QUESTS } from "@config/constants";
import { CAREER_TITLES } from "@lib/economy/careers.util";
import { TOOLS } from "@lib/economy/gathering.util";
import { boosted } from "@lib/economy/petEffects.util";
import { repairOf } from "@lib/economy/repairs.util";
import { dailyPay, shiftPay } from "@lib/economy/rewards.util";
import { findJob, findShopItem, JOBS } from "@lib/economy/shop.util";
import { TREASURE_DEFAULTS } from "@testify/shared";

/** The everyday ways to earn mesos: the daily, begging, jobs and what a Mechanic's shift brings. */

const DOCTOR = findJob("doctor")!;
const DRIVER = findJob("delivery_driver")!;
const RANGER = findJob("ranger")!;
const LAPTOP = findShopItem("laptop")!;
const CAREER_STEPS = (CAREER_TITLES[DRIVER.id] ?? []).map((title) => title.at);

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
			["What if I miss a task, or get it wrong?", "You keep your pay and only miss the extra."],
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
							...(job.anyOf === undefined ? [] : [capital(job.anyOf.words)]),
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
					["Mechanic", "Nothing to answer at first", "A [repair kit](#repairing-tools)"],
					[DOCTOR.name, "Match a remedy", `${pct(CAREERS.right.remedy)} if you are right`],
				],
			),
			`After ${n(CAREERS.secondKindAt)} shifts in a job, half of its tasks are of a second kind, worth about the same. A Mechanic is then asked what is wrong, for ${n(CAREERS.faultBait)} bait.`,
			table(
				["Job", ...CAREER_STEPS.map((at) => `Title at ${n(at)} shifts`)],
				JOBS.filter((job) => job.retired !== true).map((job) => [
					job.name,
					...CAREER_STEPS.map((at) => CAREER_TITLES[job.id]?.find((title) => title.at === at)?.name ?? "None"),
				]),
			),
			`**Worked example.** A level 5 ${DOCTOR.name} earns ${n(example.base)} and ${n(example.bonus)} for the level, which is ${n(example.pay)}. A well-kept ${pet.species.name} adds ${pct(pet.boost / 100)} and one prestige adds ${pct(QUESTS.prestigeShare)}, so the shift pays **${n(boosted(example.pay, pet, 1))}**.`,
		],
	});
}

/** What a Mechanic's kit does, and who may use one. */
function repairs(): string {
	const rod = repairOf("fishing_rod")!;
	const row = (itemId: string): string[] => {
		const { full, gives, most } = repairOf(itemId)!;
		return [findShopItem(itemId)?.name ?? itemId, n(full), n(gives), n(most)];
	};
	return topic({
		title: "Repairing tools",
		plain: [
			"Rods and rifles wear out, and a **repair kit** gives them more life. A kit comes with every shift as a **Mechanic**, and there is no other way to get one.",
			"`/gather repair` uses a kit on your own tool. Add somebody's name and it uses it on theirs.",
		],
		questions: [
			[
				"I am not a Mechanic. Can I get my rod repaired?",
				"Yes. Ask somebody who is. They do not need to be a Mechanic any more to use the kits they hold.",
			],
			[
				"How many kits can I hold?",
				`${capital(word(KITS.held))}. Use one before your next shift, or that shift brings none.`,
			],
			["Can I sell a kit?", "No. A kit cannot be sold or given away, only used."],
		],
		nerdy: [
			table(
				["Tool", "Lasts", "A kit gives back", "Kits it can take"],
				TOOLS.filter((tool) => repairOf(tool.itemId) !== undefined).map((tool) => row(tool.itemId)),
				[1, 2, 3],
			),
			"Everybody's tools can be repaired once a day, whoever does it. A tool has to be worn enough to take the whole kit, and a Starter Rod is too simple to repair.",
			`**Worked example.** A Fishing Rod lasts ${n(rod.full)} casts. With every kit it can take, it lasts ${n(rod.full + rod.gives * rod.most)}, which is a second rod you did not have to buy.`,
		],
	});
}

export function earningPage(): EconomyPage {
	return economyPage("economy-earning", [daily(), jobs(), repairs()]);
}
