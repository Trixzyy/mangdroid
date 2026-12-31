import { capital, economyPage, type EconomyPage, list, each, word, n, pct, table, topic } from "./text";
import { ECONOMY_COOLDOWNS, FISHING_SPOTS, LUCK } from "@config/constants";
import { CATCH_SETS } from "@lib/economy/collection.util";
import { type FishingSpot, SPOTS } from "@lib/economy/fishingSpots.util";
import {
	BAG_STACKS,
	BAIT_PER_FIND,
	type Catch,
	expectedValue,
	findCatch,
	type LootTable,
	rowsOf,
	SCOUT_ODDS,
	SCOUT_PLACES,
	scoutExpectedCoins,
	type ScoutRisk,
	type Tool,
	TOOLS,
} from "@lib/economy/gathering.util";
import { findShopItem } from "@lib/economy/shop.util";

/** Fishing, hunting and scouting, and the luck that helps with two of them. */

const tool = (itemId: string): Tool => TOOLS.find((entry) => entry.itemId === itemId)!;
const ROD = tool("fishing_rod");
const CARBON = tool("carbon_rod");
const RIFLE = tool("hunting_rifle");

const nameOf = ({ itemId }: Tool): string => findShopItem(itemId)?.name ?? itemId;
const priceOf = ({ itemId }: Tool): number => findShopItem(itemId)?.price ?? 0;

function chanceOf(table: LootTable, id: string, luck = 0): number {
	const rows = rowsOf(table, false, luck);
	return (rows.find((row) => row.id === id)?.weight ?? 0) / rows.reduce((sum, row) => sum + row.weight, 0);
}

const sizeRange = ({ size, unit }: Catch): string => `${String(size[0])} to ${String(size[1])} ${unit}`;

function toolTable(tools: readonly Tool[]): string {
	return table(
		["Tool", "Price", "Lasts", "A catch is worth", "What it leaves you over its life"],
		tools.map((entry) => [
			nameOf(entry),
			n(priceOf(entry)),
			`${n(entry.uses)} goes`,
			`${n(expectedValue(entry.table))} on average`,
			n(expectedValue(entry.table) * entry.uses - priceOf(entry)),
		]),
		[1, 4],
	);
}

function catchTable(tools: readonly Tool[]): string {
	return table(
		["Catch", "Rarity", "Sells for", ...tools.map(nameOf), "Size"],
		rowsOf(tools[0]!.table).map(({ id }) => {
			const found = findCatch(id)!;
			return [
				`${found.emoji} ${found.name}`,
				found.rarity,
				n(found.price),
				...tools.map((entry) => pct(chanceOf(entry.table, id))),
				sizeRange(found),
			];
		}),
		[2, ...tools.map((_, index) => index + 3)],
	);
}

function spotTable(spot: FishingSpot): string[] {
	const turns = Object.entries(spot.visitors?.at ?? {}).map(([part, id]) => `${findCatch(id)!.name} (${part})`);
	return [
		`**${spot.name}**, where a catch is worth ${n(expectedValue(spot.rows.rod))} with a ${nameOf(ROD)} and ${n(expectedValue(spot.rows.carbon))} with a ${nameOf(CARBON)}:`,
		table(
			["Fish", "Rarity", "Sells for", nameOf(ROD), nameOf(CARBON), "Size"],
			spot.rows.rod
				.filter((row) => findCatch(row.id)!.rarity !== "junk")
				.map(({ id, weight }) => {
					const found = findCatch(id)!;
					const carbon = spot.rows.carbon.find((row) => row.id === id)?.weight ?? 0;
					const name = `${found.emoji} ${found.name}`;
					return [
						id === spot.visitors?.usual ? `${name}, or ${turns.join(" or ")}` : name,
						found.rarity,
						n(found.price),
						pct(weight / 100),
						pct(carbon / 100),
						sizeRange(found),
					];
				}),
			[2, 3, 4],
		),
	];
}

function fishing(): string {
	const saved = expectedValue(ROD.table, true) - expectedValue(ROD.table);
	return topic({
		title: "Fishing",
		plain: [
			`Buy a ${nameOf(ROD)} in \`/shop\`, then \`/gather fish\` ${each(ECONOMY_COOLDOWNS.fish)}. What you catch goes in your bag. \`/gather bag\` shows it and \`/gather sell\` sells the lot.`,
			`A rod wears out and then you need another, unless a Mechanic [repairs it](earning.md#repairing-tools). A ${nameOf(ROD)} lasts ${n(ROD.uses)} casts. A ${nameOf(CARBON)} costs more, lasts ${n(CARBON.uses)} and finds rarer fish.`,
			`\`/gather spots\` lets you choose **where**: ${SPOTS.map((spot) => spot.name.toLowerCase()).join(", ")}. They pay about the same, but each has fish of its own, and some only bite at one time of day. The deep sea needs a boat ticket, ${n(FISHING_SPOTS.boatTicket)} for a day.`,
			"**Bait** keeps the old boots away. You find it by scouting, and your next casts use it by themselves.",
		],
		questions: [
			[
				"Which spot is best?",
				"None of them, for mesos. Go where the fish you are missing are: the ones outside the pier make up the Angler's collection, which earns a title.",
			],
			[
				"What happens when my boat ticket runs out?",
				"You are back at the pier, and nothing is lost. The ticket counts hours, not casts, so buy one when you have time to fish.",
			],
			[
				"Does a rod pay for itself?",
				`Yes. A ${nameOf(ROD)} has earned its price back after about ${n(Math.ceil(priceOf(ROD) / expectedValue(ROD.table)))} casts, and a ${nameOf(CARBON)} after about ${n(Math.ceil(priceOf(CARBON) / expectedValue(CARBON.table)))}.`,
			],
			["Which rod is used if I have both?", `The ${nameOf(CARBON)}, always.`],
			[
				"What if my bag is full?",
				`It holds ${n(BAG_STACKS)} kinds of catch, and as many of each as you like. A new kind that does not fit is sold on the spot.`,
			],
		],
		nerdy: [
			toolTable([ROD, CARBON]),
			catchTable([ROD, CARBON]),
			...SPOTS.slice(1).flatMap(spotTable),
			`Fish that take turns have the same price and the same chance. Morning starts at 05:00 UTC, the day at 11:00, the evening at 17:00 and the night at 22:00.`,
			`**Worked example.** One cast with a ${nameOf(ROD)} is worth ${n(expectedValue(ROD.table))} on average, and the cast itself costs ${n(priceOf(ROD) / ROD.uses)} in wear. With bait there is no junk, so the average goes up by ${n(saved)} to ${n(expectedValue(ROD.table, true))}.`,
		],
	});
}

function hunting(): string {
	return topic({
		title: "Hunting",
		plain: [
			`Hunting works like fishing with a ${nameOf(RIFLE)}: \`/gather hunt\` ${each(ECONOMY_COOLDOWNS.hunt)}. You wait longer and the rifle lasts ${n(RIFLE.uses)} hunts, but every catch is worth more.`,
		],
		questions: [
			[
				"Is hunting better than fishing?",
				`For each go, yes. For each hour, a ${nameOf(CARBON)} is better, if you are there to cast it. Hunting suits people who look in now and then.`,
			],
			["Does bait work for hunting?", "No, only for fishing."],
		],
		nerdy: [
			toolTable([RIFLE]),
			catchTable([RIFLE]),
			`**Worked example.** A hunt is worth ${n(expectedValue(RIFLE.table))} on average and costs ${n(priceOf(RIFLE) / RIFLE.uses)} in wear, which leaves ${n(expectedValue(RIFLE.table) - priceOf(RIFLE) / RIFLE.uses)}.`,
		],
	});
}

const RISKS: readonly { risk: ScoutRisk; name: string }[] = [
	{ risk: "safe", name: "Steady pickings" },
	{ risk: "steady", name: "Could go either way" },
	{ risk: "wild", name: "Big finds or nothing" },
];

function scouting(): string {
	return topic({
		title: "Scouting",
		plain: [
			`\`/gather scout\` needs no tool at all. ${capital(each(ECONOMY_COOLDOWNS.scout))} you are offered three places, and you pick one to look around. You might also come home with a Padlock or some bait.`,
			"Once in a very long while there is a fourth place on the list. We are not going to tell you about it. Go and see.",
		],
		questions: [
			[
				"Which place is best?",
				"They pay about the same in the end. Pick a steady one for a little every time, or a wild one for a chance at more.",
			],
		],
		nerdy: [
			table(
				["The button says", "Places", "Finds nothing", "Otherwise pays", "On average", "Also finds something"],
				RISKS.map(({ risk, name }) => {
					const odds = SCOUT_ODDS[risk];
					return [
						name,
						SCOUT_PLACES.filter((place) => place.risk === risk)
							.map((place) => place.name)
							.join(", "),
						pct(odds.nothing),
						`${n(odds.min)} to ${n(odds.max)}`,
						n(scoutExpectedCoins(risk)),
						pct(odds.find),
					];
				}),
				[2, 4, 5],
			),
			`One find in three is a Padlock. The others are ${n(BAIT_PER_FIND)} bait.`,
			`**Worked example.** A wild place pays ${n((SCOUT_ODDS.wild.min + SCOUT_ODDS.wild.max) / 2)} on average when there is something there, which is ${pct(1 - SCOUT_ODDS.wild.nothing)} of the time, so it comes to ${n(scoutExpectedCoins("wild"))} a trip.`,
		],
	});
}

/** What a whole smoothie adds to the hunts it covers, on average. */
export function smoothieGain(): number {
	return (expectedValue(RIFLE.table, false, LUCK.smoothie.luck) - expectedValue(RIFLE.table)) * LUCK.smoothie.uses;
}

function luck(): string {
	const { luck: sip, uses, price } = LUCK.smoothie;
	const rarest = findCatch("white_stag")!;
	const lasting = CATCH_SETS.reduce((sum, set) => sum + set.luck, 0);
	return topic({
		title: "Luck",
		plain: [
			"Luck makes the better catches turn up more often when you fish or hunt. It does nothing anywhere else: not at work, not in a heist and not in the lottery.",
			list(
				`A **Mango Smoothie** from \`/shop\` gives ${n(sip)} luck for your next ${n(uses)} casts or hunts. Press **Use** on it in \`/inventory\`.`,
				"A **Golden Mango** gives more, for longer. No shop sells one.",
				`**Your collection** gives luck for good. Find everything in a set and it is yours for ever, up to ${n(lasting)} altogether.`,
			),
			"`/gather collection` shows your luck, every catch you have found, the size of your best one, and what is missing.",
		],
		questions: [
			[
				"Does a smoothie pay for itself?",
				"Not quite, on average. It is for chasing a catch you are missing, not for getting rich.",
			],
			[
				"Can I drink two at once?",
				"Two of the same drink last twice as long, but the luck does not double. A different drink has to wait until the first is finished.",
			],
			["Do I lose my collection if I prestige?", "No. Your collection and its luck stay."],
		],
		nerdy: [
			`Luck is added up and never counts for more than ${n(LUCK.cap)}. Each point makes every uncommon, rare, epic and legendary catch 1% heavier in the draw. Common catches and junk stay as they are.`,
			table(
				["Set", "Catches in it", "Luck for finishing it"],
				CATCH_SETS.map((set) => [set.name, n(set.ids.length), set.luck > 0 ? `+${n(set.luck)}` : "A title"]),
				[1, 2],
			),
			table(
				["Luck", `${rarest.name} chance`, ...[ROD, CARBON, RIFLE].map((entry) => `${nameOf(entry)}, average catch`)],
				[0, lasting, sip, LUCK.goldenMango.luck, LUCK.cap].map((amount) => [
					n(amount),
					`${String(Math.round(chanceOf(RIFLE.table, rarest.id, amount) * 10_000) / 100)}%`,
					...[ROD, CARBON, RIFLE].map((entry) => n(expectedValue(entry.table, false, amount))),
				]),
				[0, 1, 2, 3, 4],
			),
			`**Worked example.** ${capital(word(uses))} hunts with a Mango Smoothie earn about ${n(smoothieGain())} more than ${word(uses)} without. The smoothie costs ${n(price)}.`,
		],
	});
}

export function gatheringPage(): EconomyPage {
	return economyPage("economy-gathering", [fishing(), hunting(), scouting(), luck()]);
}
