import {
	type EconomyPage,
	list,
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
import { ECONOMY_COOLDOWNS, FISHING_SPOTS, HOUR_MS, LUCK, PET_TRIPS, PETS } from "@config/constants";
import { CATCH_SETS } from "@lib/economy/collection.util";
import { type FishingSpot, SPOTS } from "@lib/economy/fishingSpots.util";
import {
	BAG_STACKS,
	BAIT_PER_FIND,
	type Catch,
	CATCHES,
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
import { careFactor, PERK_TEXT, perksOf } from "@lib/economy/petEffects.util";
import { ALL_PETS } from "@lib/economy/pets.util";
import { findShopItem } from "@lib/economy/shop.util";

/** Page three of the guide: fishing, hunting, scouting, luck, and the pets that help with all of them. */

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
			`A rod wears out and then you need another. A ${nameOf(ROD)} lasts ${n(ROD.uses)} casts. A ${nameOf(CARBON)} costs more, lasts ${n(CARBON.uses)} and finds rarer fish.`,
			`\`/gather spots\` lets you choose **where**: ${SPOTS.map((spot) => spot.name.toLowerCase()).join(", ")}. They pay about the same, but each has fish of its own, and some only bite at one time of day. The deep sea needs a boat ticket, ${n(FISHING_SPOTS.boatTicket)} for a day.`,
			"**Bait** keeps the old boots away. You find it by scouting, and your next casts use it by themselves.",
		],
		questions: [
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

function pets(): string {
	const [cheapest] = ALL_PETS;
	const dearest = ALL_PETS[ALL_PETS.length - 1]!;
	const husky = petAt("dog", 100);
	const hungry = petAt("dog", 50);
	const fades = (100 - PETS.careFull) / PETS.decayPerHour;
	const gone = (100 - PETS.careNone) / PETS.decayPerHour;
	const perk = (key: keyof typeof PERK_TEXT, size: string): string[] => [
		PERK_TEXT[key].name,
		ALL_PETS.find((pet) => perksOf(pet.rarity).includes(key))?.rarity ?? "",
		PERK_TEXT[key].does,
		size,
	];
	return topic({
		title: "Pets",
		plain: [
			"A pet adds to what you earn from working, catches and scouting, and helps your crew in a heist. Rarer pets do more. You can have one at a time, from the **Pets** section of `/shop`.",
			"Look after it and it gives its best. `/pet feed` costs a few mesos, `/pet walk` is free, and once a day is about right. `/pet view` shows exactly what it is doing for you.",
		],
		questions: [
			[
				"Why did my pet stop helping?",
				`It is hungry or bored. A pet's help fades as it is neglected and comes back the moment you feed it and walk it. Left completely alone it stops helping after about ${wait(gone * HOUR_MS)}.`,
			],
			["Can my pet die or run away?", "Never. The worst it does is sulk."],
			[
				"What are trips?",
				`**Send on a trip** on its card sends it out for ${wait(PET_TRIPS.awayMs)}. It comes back with a postcard, and sometimes with bait or something from the place it went. Forgetting about it costs nothing: the postcard waits, and your pet helps you as usual while it is out.`,
			],
			[
				"Which pet should I get?",
				`Any. Even a ${n(cheapest?.price ?? 0)} ${cheapest?.name ?? ""} adds ${pct((cheapest?.boost ?? 0) / 100)}, and food always costs less than a pet earns you if you play most days. An Epic or Legendary one also pays you by the hour.`,
			],
			["Do I get my money back if I rehome it?", "Half of its price."],
		],
		nerdy: [
			`A pet starts to fade when its happiness or its fullness is under ${pct(PETS.careFull / 100)}, whichever is lower. Both fall by ${n(PETS.decayPerHour)} points an hour, so a pet you have just fed and walked is at its best for ${wait(fades * HOUR_MS)}.`,
			table(
				["The lower bar", "How much of its help it gives"],
				[100, 80, 65, 50, 35, 20].map((care) => [pct(care / 100), pct(careFactor(care))]),
				[0, 1],
			),
			`**Worked example.** A ${husky.species.name} adds ${pct(husky.boost / 100)} to your pay. Let its lower bar drop to 50% and it gives half of that, ${pct(hungry.boost / 100)}. Feeding it costs ${n(husky.species.feedCost)}.`,
			table(
				["Perk", "From", "What it does", "How much"],
				[
					perk("finder", `${pct(PETS.finderChance)} of the time`),
					perk("guard", `${pct(PETS.guardShare)} of what they would take`),
					perk("swift", `${pct(PETS.swiftShare)} shorter`),
					perk("generous", `${pct(PETS.generousShare)} more`),
				],
			),
			"A pet has every perk of its own rarity and of the ones below it.",
			`A pet can leave on a trip ${wait(PET_TRIPS.everyMs)} after it last left. It brings ${n(PET_TRIPS.bait)} pieces of bait ${pct(PET_TRIPS.baitChance)} of the time and a catch from where it went, worth about 100 mesos on average, ${pct(PET_TRIPS.catchChance)} of the time. A pet that left with both bars at ${pct(PETS.careFull / 100)} or more comes back as happy as after a walk.`,
			table(
				["Pet", "Rarity", "Price", "Adds to pay", "Food", "Pays an hour", "In a heist"],
				ALL_PETS.map((pet) => [
					`${pet.emoji} ${pet.name}`,
					pet.rarity,
					n(pet.price),
					pct(pet.boost / 100),
					n(pet.feedCost),
					pet.allowance > 0 ? n(pet.allowance) : "Nothing",
					points(PETS.heistBonus[pet.rarity]),
				]),
				[2, 3, 4, 5],
			),
			`The dearest pet, the ${dearest.name}, costs ${n(dearest.price)}. It is a treat for somebody who has everything, not a way to get rich.`,
		],
	});
}

export function gatheringPage(): EconomyPage {
	const intro = `Fishing, hunting and scouting, how luck helps, and the pets that make all of it pay more. There are ${n(CATCHES.length)} catches to find. ${RATES_NOTE} Back to [the economy guide](../economy.md).`;
	return {
		slug: "economy-gathering",
		file: "docs/economy/gathering.md",
		markdown: [
			pageTop("Gathering and pets", intro, ["Fishing", "Hunting", "Scouting", "Luck", "Pets"]),
			fishing(),
			hunting(),
			scouting(),
			luck(),
			pets(),
		].join("\n\n"),
	};
}
