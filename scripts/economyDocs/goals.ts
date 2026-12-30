import { economyPage, type EconomyPage, n, pct, table, topic, word } from "./text";
import { ECONOMY, FACILITIES, QUESTS, STARTER_ROD_USES } from "@config/constants";
import { FIRST_STEPS, rewardText } from "@lib/economy/firstSteps.util";
import { ACHIEVEMENTS, prestigeCost, QUEST_POOL } from "@lib/economy/quests.util";
import { findBusiness } from "@lib/economy/shop.util";

/** What there is to work towards: first steps, daily quests, achievements and prestige, which are the tabs of `/quests`. */

function firstSteps(): string {
	return topic({
		title: "First steps",
		plain: [
			`New here? \`/quests first-steps\` has ${word(FIRST_STEPS.length)} small goals that show you round. Each one pays by itself, once, as soon as you reach it. There is nothing to claim, and none of them runs out.`,
		],
		questions: [
			[
				"I have been here a while. Do I still get them?",
				"Yes. What you have already done counts. Open the tab and it pays. Once every step is done, the tab goes away.",
			],
			["Do they start again after a prestige?", "No. They pay once and stay done."],
		],
		nerdy: [
			table(
				["First step", "Gives"],
				FIRST_STEPS.map((step) => [step.text, rewardText(step.reward, 100)]),
			),
			`The Starter Rod lasts ${n(STARTER_ROD_USES)} casts, catches what a Fishing Rod does, and cannot be bought, sold or repaired.`,
		],
	});
}

function daily(): string {
	const desk = findBusiness("tech_company")!;
	const [one, two] = FACILITIES.tech_company.swaps;
	return topic({
		title: "Daily quests",
		plain: [
			`\`/quests\` gives you ${word(QUESTS.perDay)} small jobs a day, picked from things you can do. Finish one and press **Claim**. Claim all ${word(QUESTS.perDay)} for a bonus.`,
		],
		questions: [
			["When do new quests come?", "At midnight UTC. A quest you finished but did not claim by then is gone."],
			[
				"Why did feeding my pet not count?",
				`It was not hungry. Feeding and walking count once the bar is below ${pct(QUESTS.careBelow / 100)}.`,
			],
			[
				"Can I swap a quest I do not like?",
				`With an improved ${desk.name}, yes: ${word(one)} a day, or ${word(two)} once it is improved twice. Only a quest you have not started. See [property](spending.md#property).`,
			],
		],
		nerdy: [
			table(
				["Quest", "Pays"],
				[
					...QUEST_POOL.map((quest) => [quest.text, n(quest.reward)]),
					["**All of the day's quests**", n(QUESTS.allDoneBonus)],
				],
				[1],
			),
			"You only get a quest you can do: fishing needs a rod, hunting a rifle, and feeding and walking a pet. No two quests of a day are of the same kind.",
		],
	});
}

function achievements(): string {
	return topic({
		title: "Achievements",
		plain: [
			`There are ${n(ACHIEVEMENTS.length)} achievements for milestones, such as a number of shifts or a long daily streak. They pay by themselves, once each. \`/quests achievements\` shows how close you are.`,
		],
		nerdy: [
			table(
				["Achievement", "For", "Pays"],
				ACHIEVEMENTS.map((entry) => [entry.name, entry.text, entry.reward > 0 ? n(entry.reward) : "Bragging rights"]),
				[2],
			),
		],
	});
}

function prestige(): string {
	return topic({
		title: "Prestige",
		plain: [
			"Prestige is starting again on purpose. You give up your wallet, your bank, your house and your businesses. In return you earn more from work, the daily, gathering, houses, businesses and daily quests, for good, and get a star beside your name.",
			"Your bag and your progress on today's quests go too, so sell your catches and claim your quests first.",
			"You keep your pet, your items, your titles and colours, your collection, your job level and your achievements. Find it on the **Prestige** tab of `/quests`.",
		],
		questions: [
			[
				"When should I do it?",
				"When you have run out of things to buy. It cannot be undone, and the bot asks you twice.",
			],
			[
				"Should I spend first?",
				"Yes. A pet, tools, titles and colours all stay with you, so spend whatever you have over what it costs.",
			],
		],
		nerdy: [
			`What counts is your wallet, your bank and what your house and businesses cost, so there is no need to sell them first. Mesos in a heist, a raid or a bounty do not count, and come back by their own rules. You start again with ${n(ECONOMY.startingWallet)} in your wallet. The weekly goal, achievements, a pet's allowance, begging, heists and robbing pay the same as before. Each prestige adds ${pct(QUESTS.prestigeShare)}, up to ${n(QUESTS.prestigeMax)} times.`,
			table(
				["Prestige", "You need", "You then earn"],
				Array.from({ length: QUESTS.prestigeMax }, (_, level) => [
					n(level + 1),
					n(prestigeCost(level)),
					`${pct(QUESTS.prestigeShare * (level + 1))} more`,
				]),
				[0, 1, 2],
			),
		],
	});
}

export function goalsPage(): EconomyPage {
	return economyPage("economy-goals", [firstSteps(), daily(), achievements(), prestige()]);
}
