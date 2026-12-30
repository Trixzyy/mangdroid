import {
	type EconomyPage,
	each,
	word,
	capital,
	n,
	pageTop,
	pct,
	petAt,
	points,
	RATES_NOTE,
	table,
	topic,
	wait,
} from "./text";
import {
	BOUNTIES,
	ECONOMY,
	ECONOMY_COOLDOWNS,
	CONTRACT,
	GOAL,
	HEIST_GEAR,
	PETS,
	QUESTS,
	STARTER_ROD_USES,
} from "@config/constants";
import { afterFee, raidChance, raidStake, raidTake, shareEach } from "@lib/economy/bounty.util";
import { CONTRACTS, PART_WORDS } from "@lib/economy/contracts.util";
import { FIRST_STEPS, rewardText } from "@lib/economy/firstSteps.util";
import { targetAfter } from "@lib/economy/goal.util";
import { gearFor, heistChanceWithPets } from "@lib/economy/petEffects.util";
import { ACHIEVEMENTS, prestigeCost, QUEST_POOL } from "@lib/economy/quests.util";
import { heistChance } from "@lib/economy/rewards.util";
import { findJob } from "@lib/economy/shop.util";
import { LOTTERY_LIMITS } from "@testify/shared";

/** Page four of the guide: what members do together, and what there is to work towards. */

const CREWS = Array.from(
	{ length: ECONOMY.heistMaxPlayers - ECONOMY.heistMinPlayers + 1 },
	(_, index) => index + ECONOMY.heistMinPlayers,
);
const heistPays = (ECONOMY.heistPayMin + ECONOMY.heistPayMax) / 2;

function heists(): string {
	const crew = 4;
	const phoenix = petAt("phoenix", 100);
	const hungry = petAt("phoenix", 50);
	const alone = heistChance(crew);
	const helped = heistChanceWithPets(crew, [phoenix.heistBonus, phoenix.heistBonus]);
	const halved = heistChanceWithPets(crew, [phoenix.heistBonus, hungry.heistBonus]);
	const stake = 1000;
	const gear = gearFor(helped, stake, crew);
	return topic({
		title: "Heists",
		plain: [
			`A heist is a job for ${n(ECONOMY.heistMinPlayers)} to ${n(ECONOMY.heistMaxPlayers)} people. Somebody runs \`/heist\` with a stake, and the others press **Join the crew** within ${wait(ECONOMY.heistJoinWindowMs)}. Everybody puts in the same.`,
			"Win, and everybody gets their stake back with more on top. Lose, and every stake is gone. If the heist is called off, everybody gets their mesos back.",
		],
		questions: [
			[
				"Is a bigger crew always better?",
				`Yes, up to ${n(ECONOMY.heistMaxPlayers)}. Every extra person adds ${points(ECONOMY.heistChancePerMember)} to the odds, and nobody's winnings get smaller for sharing.`,
			],
			[
				"Do our pets help?",
				`Yes. Each looked-after pet in the crew adds a little, but never past ${pct(PETS.heistChanceCap)} altogether. A hungry pet adds less.`,
			],
			[
				"Should we buy gear?",
				`If the crew is not at ${pct(PETS.heistChanceCap)} already. One person pays for it and everybody gets the better odds, so take turns.`,
			],
			[
				"Can I join two heists in a row?",
				`Yes. Everybody in a finished heist waits ${wait(ECONOMY_COOLDOWNS.heist)} before *starting* another, but you can always join somebody else's.`,
			],
		],
		nerdy: [
			`The odds are ${pct(ECONOMY.heistBaseChance)}, plus ${points(ECONOMY.heistChancePerMember)} for each person. A win pays each stake ${String(ECONOMY.heistPayMin)} to ${String(ECONOMY.heistPayMax)} times over, ${String(Math.round(heistPays * 100) / 100)} on average.`,
			table(
				["Crew", "Chance", "What a 1,000 stake is worth on average"],
				CREWS.map((size) => [n(size), pct(heistChance(size)), n(heistChance(size) * heistPays * 1000)]),
				[1, 2],
			),
			`So a crew needs a chance of about ${pct(1 / heistPays)} before heists make mesos over time.`,
			`**Worked example.** ${capital(word(crew))} of you raise a heist to ${pct(alone)}. Two well-kept Legendary pets add ${points(phoenix.heistBonus)} each, so ${pct(helped)}. If one of them has been left at 50%, it adds ${points(hungry.heistBonus)} instead, so ${pct(halved)}. Pets can never take it past ${pct(PETS.heistChanceCap)}.`,
			`**Gear** adds up to ${points(HEIST_GEAR.bonus)} and costs ${pct(HEIST_GEAR.potShare)} of all the stakes together. With ${n(stake)} each, that crew of ${word(crew)} pays ${n(gear.price)} to go from ${pct(helped)} to ${pct(helped + gear.bonus)}, which is worth about ${n(gear.bonus * heistPays * stake * crew)} to all of them together. A crew with room for less pays less, and one at the limit pays nothing.`,
			table(
				["Pet", "Adds at its best", "Adds at 50%"],
				Object.entries(PETS.heistBonus).map(([rarity, bonus]) => [rarity, points(bonus), points(bonus / 2)]),
				[1, 2],
			),
		],
	});
}

function bounties(): string {
	const size = 3;
	const target = 200_000;
	const rich = 1_000_000;
	const pot = 10_000;
	const guard = petAt("dog", 100).guardShare;
	const take = raidTake(target, pot, 0.5);
	return topic({
		title: "Bounties",
		plain: [
			"A bounty is a prize for raiding somebody rich. `/bounty place` puts your mesos on them, `/bounty list` shows who is wanted, and `/bounty raid` gets a crew together to go after what they have in their **bank and wallet**.",
			"If the raid works, the crew shares what it takes and the bounty. If it fails, everything the crew put in goes to the person they tried to raid.",
			`Nobody worth less than ${n(BOUNTIES.minTargetWorth)} can have a bounty on them, so new players are safe.`,
		],
		questions: [
			[
				"There is a bounty on me. What do I do?",
				`Buy a **Vault Lock** for ${n(BOUNTIES.vaultLockPrice)}. If a raid starts you are pinged, and pressing **Use a Vault Lock** in time stops it dead. A Guard pet makes a raid less likely to work.`,
			],
			[
				"Who put it there?",
				"The bot never says. It posts that you are wanted in the channel the bounty was placed in, and leaves the name out.",
			],
			[
				"How much can I lose?",
				`At most ${pct(BOUNTIES.takeMax)} of your bank and wallet together, and never more than ${n(BOUNTIES.takeCap)} times the bounty. It can happen once ${each(BOUNTIES.raidEveryMs)}, win or lose.`,
			],
			["Can I raid somebody I put a bounty on?", "No. Somebody else has to."],
		],
		nerdy: [
			table(
				["Rule", "Number"],
				[
					["The least a bounty can be", n(BOUNTIES.minAmount)],
					[
						"Crew",
						`${n(BOUNTIES.minCrew)} to ${n(BOUNTIES.maxCrew)} people, with ${wait(BOUNTIES.joinWindowMs)} to join`,
					],
					[
						"What each of them puts in",
						`${pct(BOUNTIES.stakeShare)} of their wallet, at least ${n(BOUNTIES.minStake)}`,
					],
					[
						"The odds",
						`${pct(BOUNTIES.baseChance)}, plus ${points(BOUNTIES.perMember)} each, at most ${pct(BOUNTIES.chanceCap)}`,
					],
					["A Guard pet at its best", `takes ${points(guard * BOUNTIES.guardOddsPerShare)} off the odds`],
					[
						"A win takes",
						`${pct(BOUNTIES.takeMin)} to ${pct(BOUNTIES.takeMax)} of the bank and wallet together, at most ${n(BOUNTIES.takeCap)} times the bounty`,
					],
					[
						"Taken from the bounty when a raid fails",
						`${pct(BOUNTIES.refundFee)}, and the rest goes back to whoever put it up`,
					],
					["Vault Locks you can hold", n(BOUNTIES.maxVaultLocks)],
				],
			),
			table(
				["Crew", "Chance", "Against a Guard pet"],
				CREWS.map((crew) => [n(crew), pct(raidChance(crew, [], 0)), pct(raidChance(crew, [], guard))]),
				[1, 2],
			),
			`Each raider's pet adds the same as it does in a [heist](#heists).`,
			`**Worked example.** There is ${n(pot)} on somebody with ${n(target)} in the bank. A crew of ${word(size)} has a ${pct(raidChance(size, [], 0))} chance. They win and take ${n(take)}, which with the bounty is ${n(shareEach(take + pot, size))} each. A raider with ${n(20_000)} in their wallet had ${n(raidStake(20_000))} at risk. Had they lost, the posters would have got ${n(afterFee(pot))} back.`,
			`Somebody with ${n(rich)} in the bank could lose no more than ${n(raidTake(rich, pot, 1))} to that same bounty.`,
		],
	});
}

function quests(): string {
	const last = 320;
	return topic({
		title: "Quests and the weekly goal",
		plain: [
			`\`/quests\` gives you ${word(QUESTS.perDay)} small jobs a day, picked from things you can do. Finish one and press **Claim**. Claim all ${word(QUESTS.perDay)} for a bonus.`,
			`The **weekly goal** is for the whole server. Everybody's fishing, hunting and scouting counts towards one number, and when you get there, everybody who made at least ${n(GOAL.minTrips)} trips can claim a share.`,
			`A **town contract** is for the whole server too: a job of ${n(CONTRACT.days)} days that you fill by playing as you always do. Everybody who helped at least ${n(CONTRACT.minActions)} times can claim a reward when it is done.`,
			`There are ${n(ACHIEVEMENTS.length)} **achievements** too. They pay by themselves, once each.`,
			"New here? The **First steps** tab has eight small goals that show you round. Each pays by itself, once, and none of them runs out.",
		],
		questions: [
			["When do new quests come?", "At midnight UTC. A quest you finished but did not claim by then is gone."],
			[
				"Why did feeding my pet not count?",
				`It was not hungry. Feeding and walking count once the bar is below ${pct(QUESTS.careBelow / 100)}.`,
			],
			[
				"When does the weekly goal start again?",
				"Every Monday at midnight UTC. You can claim last week's share until the end of the week after.",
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
			`The weekly goal pays ${n(GOAL.reward)} and the title Team Player. Each goal asks for ${pct(GOAL.growth - 1)} more than the server managed the week before, rounded up to the next ten, and never less than ${n(GOAL.minTarget)} trips.`,
			`**Worked example.** The server made ${n(last)} trips last week, so this week's goal is ${n(targetAfter(last))}. A quiet week makes the next one easier.`,
			table(
				["Town contract", "Asks for", "These two count double"],
				CONTRACTS.map((entry) => [
					entry.name,
					entry.parts.map((part) => PART_WORDS[part]).join(", "),
					entry.jobs.map((id) => findJob(id)?.name ?? id).join(", "),
				]),
			),
			`A contract lasts ${n(CONTRACT.days)} days and pays ${n(CONTRACT.reward)} and ${n(CONTRACT.bait)} bait. Each part is ${pct(CONTRACT.share)} of what the server did in a usual ${n(CONTRACT.days)} days over the last two weeks, and one person can fill ${pct(CONTRACT.limit)} of it. Counting double takes ${n(CONTRACT.expertAt)} shifts in that job.`,
			table(
				["First step", "Gives"],
				FIRST_STEPS.map((step) => [step.text, rewardText(step.reward, 100)]),
			),
			`The Starter Rod lasts ${n(STARTER_ROD_USES)} casts, catches what a Fishing Rod does, and cannot be bought or sold. Steps stay done after a prestige.`,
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

function lottery(): string {
	const fee = 100;
	const mine = 5;
	const sold = 40;
	const pool = 1000;
	return topic({
		title: "The lottery",
		plain: [
			"If your server runs one, `/lottery info` shows the prize and when it is drawn, with buttons to buy tickets. Every ticket makes the prize bigger. When the time comes, a winner is drawn and paid straight away.",
		],
		questions: [
			["Do more tickets help?", "Yes. Twice the tickets is twice the chance."],
			["What if nobody enters?", "The prize rolls over to the next draw."],
			["Why is there no lottery here?", "Somebody who manages the server has to start one, with `/lottery setup`."],
		],
		nerdy: [
			`Your chance is your tickets out of all the tickets sold. A server can draw up to ${n(LOTTERY_LIMITS.maxWinners)} winners, who split the prize equally. Nobody can win twice in one draw.`,
			`Everything paid for tickets goes into the prize, so the bot keeps nothing. Only a starting prize set by the server adds new mesos.`,
			`**Worked example.** Tickets cost ${n(fee)} and the server adds ${n(pool)}. ${n(sold)} are sold, so the prize is ${n(sold * fee + pool)}. You hold ${n(mine)}, which is a ${pct(mine / sold)} chance. You paid ${n(mine * fee)}, and on average you get back ${n((mine / sold) * (sold * fee + pool))}.`,
		],
	});
}

export function togetherPage(): EconomyPage {
	const intro = `What to do with other people, and what to work towards. ${RATES_NOTE} Back to [the economy guide](../economy.md).`;
	return {
		slug: "economy-together",
		file: "docs/economy/together.md",
		markdown: [
			pageTop("Together and long-term", intro, [
				"Heists",
				"Bounties",
				"Quests and the weekly goal",
				"Prestige",
				"The lottery",
			]),
			heists(),
			bounties(),
			quests(),
			prestige(),
			lottery(),
		].join("\n\n"),
	};
}
