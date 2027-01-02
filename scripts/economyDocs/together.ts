import { capital, economyPage, type EconomyPage, each, word, n, pct, petAt, points, table, topic, wait } from "./text";
import { BOUNTIES, ECONOMY, ECONOMY_COOLDOWNS, CONTRACT, GOAL, HEIST_GEAR, PETS } from "@config/constants";
import { afterFee, raidChance, raidStake, raidTake, shareEach } from "@lib/economy/bounty.util";
import { contractReward, CONTRACTS, limitOf, PART_WORDS, partSize } from "@lib/economy/contracts.util";
import { targetAfter } from "@lib/economy/goal.util";
import { gearFor, heistChanceWithPets } from "@lib/economy/petEffects.util";
import { heistChance } from "@lib/economy/rewards.util";
import { findJob } from "@lib/economy/shop.util";
import { LOTTERY_LIMITS } from "@testify/shared";

/** What members do together: heists, bounties, the server's two shared goals and the lottery. */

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
			"Placing one posts a **Wanted** message in the channel, and its **Open a raid** button does the same as `/bounty raid`.",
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
				`At most ${pct(BOUNTIES.takeMax)} of your bank and wallet together, and never more than ${n(BOUNTIES.takeCap)} times the bounty. It can happen once ${each(BOUNTIES.raidEveryMs)}, win or lose. A raid that is called off does not count.`,
			],
			["Can I raid somebody I put a bounty on?", "No. Somebody else has to."],
			[
				"Why did a raid take nothing?",
				"They had nothing in their bank or their wallet by then. The crew still shares the bounty.",
			],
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

function goal(): string {
	const last = 320;
	return topic({
		title: "The weekly goal",
		plain: [
			`The whole server works on one number. Everybody's fishing, hunting and scouting counts towards it, one for each trip, and when you get there, everybody who made at least ${n(GOAL.minTrips)} trips can claim a share.`,
			"`/quests goal` shows how far along you are, with the **Claim** button. The bot says so in chat when the goal is reached.",
		],
		questions: [
			[
				"When does it start again?",
				"Every Monday at midnight UTC. You can claim last week's share until the end of the week after.",
			],
			["Do shifts count?", "Not here. They count towards a [town contract](#town-contracts)."],
		],
		nerdy: [
			`A share is ${n(GOAL.reward)} mesos, and the first one you claim also gives you the title Team Player. Each goal asks for ${pct(GOAL.growth - 1)} more than the server managed the week before, rounded up to the next ten, and never less than ${n(GOAL.minTarget)} trips.`,
			`**Worked example.** The server made ${n(last)} trips last week, so this week's goal is ${n(targetAfter(last))}. A quiet week makes the next one easier.`,
		],
	});
}

function contracts(): string {
	const did = 280;
	const size = partSize("fish", did);
	return topic({
		title: "Town contracts",
		plain: [
			`A town contract is a job for the whole server that lasts ${n(CONTRACT.days)} days, such as catching fish and working shifts for a festival. You fill it by playing as you always do. There is nothing to sign up for.`,
			`Everybody who helped at least ${n(CONTRACT.minActions)} times can claim a reward when it is done, and it is bigger the more of you there are. \`/quests goal\` shows it, under the weekly goal.`,
		],
		questions: [
			[
				"Can I fill it by myself?",
				`No. One person can add ${pct(CONTRACT.limit)} of each part, so it takes at least ${word(1 / CONTRACT.limit)} of you.`,
			],
			[
				"What if we do not finish it?",
				"Nobody loses anything, and the next one starts. If you did finish, you can claim until the end of the next contract.",
			],
			[
				"Why is there no contract here?",
				`One opens once at least ${word(CONTRACT.leastPeople)} people have played in the last two weeks.`,
			],
			["Can others see what I added?", "No. The server sees totals, and your own part is shown only to you."],
		],
		nerdy: [
			table(
				["Town contract", "Asks for", "These two jobs count double"],
				CONTRACTS.map((entry) => [
					entry.name,
					entry.parts.map((part) => PART_WORDS[part]).join(", "),
					entry.jobs.map((id) => findJob(id)?.name ?? id).join(", "),
				]),
			),
			`They take turns in that order. Everybody who helped gets ${n(CONTRACT.perPerson)} for each person who did, counting at least ${n(CONTRACT.leastPeople)} and at most ${n(CONTRACT.mostPeople)} of them, so ${n(contractReward(0))} to ${n(contractReward(CONTRACT.mostPeople))}, and ${n(CONTRACT.bait)} bait. If more people help after you claimed, you can claim the difference. Counting double takes ${n(CONTRACT.expertAt)} shifts in that job, and the limit stays the same.`,
			`Each part is ${pct(CONTRACT.share)} of what the server did in a usual ${n(CONTRACT.days)} days over the last two weeks, rounded up to a multiple of four.`,
			`**Worked example.** The server cast ${n(did)} times in two weeks, which is ${n((did / CONTRACT.historyDays) * CONTRACT.days)} in ${n(CONTRACT.days)} days. The contract asks for ${n(size)} casts, and one person can add ${n(limitOf(size))} of them.`,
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
	return economyPage("economy-together", [heists(), bounties(), goal(), contracts(), lottery()]);
}
