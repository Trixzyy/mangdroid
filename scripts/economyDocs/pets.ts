import { economyPage, type EconomyPage, n, pct, petAt, points, table, topic, wait } from "./text";
import { HOUR_MS, PET_TRIPS, PETS } from "@config/constants";
import { careFactor, PERK_TEXT, perksOf } from "@lib/economy/petEffects.util";
import { ALL_PETS } from "@lib/economy/pets.util";
import { TRIP_PLACES } from "@lib/economy/petTrips.util";

/** Pets: what each one does, how to look after it, and the trips it goes on. */

function does(): string {
	const [cheapest] = ALL_PETS;
	const dearest = ALL_PETS[ALL_PETS.length - 1]!;
	const perk = (key: keyof typeof PERK_TEXT, size: string): string[] => [
		PERK_TEXT[key].name,
		ALL_PETS.find((pet) => perksOf(pet.rarity).includes(key))?.rarity ?? "",
		PERK_TEXT[key].does,
		size,
	];
	return topic({
		title: "What a pet does",
		plain: [
			"A pet adds to what you earn from working, catches and scouting, and helps your crew in a heist. Rarer pets do more. You can have one at a time, from the **Pets** section of `/shop`.",
			"Uncommon pets and better have **perks** as well, such as stopping part of a robbery. `/pet view` shows exactly what yours is doing for you.",
		],
		questions: [
			[
				"Which pet should I get?",
				`Any. Even a ${n(cheapest?.price ?? 0)} ${cheapest?.name ?? ""} adds ${pct((cheapest?.boost ?? 0) / 100)}, and food always costs less than a pet earns you if you play most days. An Epic or Legendary one also pays you by the hour.`,
			],
			["Do I get my money back if I rehome it?", "Half of its price."],
		],
		nerdy: [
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
			`The dearest pet, the ${dearest.name}, costs ${n(dearest.price)}. It is a treat for somebody who has everything, not a way to get rich.`,
		],
	});
}

function care(): string {
	const husky = petAt("dog", 100);
	const hungry = petAt("dog", 50);
	const fades = (100 - PETS.careFull) / PETS.decayPerHour;
	const gone = (100 - PETS.careNone) / PETS.decayPerHour;
	return topic({
		title: "Looking after your pet",
		plain: [
			"Look after it and it gives its best. `/pet feed` costs a few mesos, `/pet walk` is free, and once a day is about right. The buttons on `/pet view` do the same.",
		],
		questions: [
			[
				"Why did my pet stop helping?",
				`It is hungry or bored. A pet's help fades as it is neglected and comes back the moment you feed it and walk it. Left completely alone it stops helping after about ${wait(gone * HOUR_MS)}.`,
			],
			["Can my pet die or run away?", "Never. The worst it does is sulk."],
			["Can I give it a name?", "Yes, with `/pet rename`, and you can change it as often as you like."],
		],
		nerdy: [
			`A pet starts to fade when its happiness or its fullness is under ${pct(PETS.careFull / 100)}, whichever is lower. Both fall by ${n(PETS.decayPerHour)} points an hour, so a pet you have just fed and walked is at its best for ${wait(fades * HOUR_MS)}.`,
			table(
				["The lower bar", "How much of its help it gives"],
				[100, 80, 65, 50, 35, 20].map((care) => [pct(care / 100), pct(careFactor(care))]),
				[0, 1],
			),
			`**Worked example.** A ${husky.species.name} adds ${pct(husky.boost / 100)} to your pay. Let its lower bar drop to 50% and it gives half of that, ${pct(hungry.boost / 100)}. Feeding it costs ${n(husky.species.feedCost)}.`,
		],
	});
}

function trips(): string {
	return topic({
		title: "Pet trips",
		plain: [
			`Press **Send on a trip** on its card, or use \`/pet trip\`, and your pet is away for ${wait(PET_TRIPS.awayMs)}. It comes back with a postcard, and sometimes with bait or something from the place it went.`,
		],
		questions: [
			[
				"Does it still help me while it is out?",
				"Yes, as usual, and you can feed it. Only a walk has to wait until it is back.",
			],
			[
				"What if I forget about it?",
				"Nothing is lost. The postcard waits for as long as it takes, and your pet cannot get lost or hurt.",
			],
			["Can I choose where it goes?", "No. It decides."],
		],
		nerdy: [
			`A pet can leave on a trip ${wait(PET_TRIPS.everyMs)} after it last left. It brings ${n(PET_TRIPS.bait)} pieces of bait ${pct(PET_TRIPS.baitChance)} of the time and a catch from where it went, worth about 100 mesos on average, ${pct(PET_TRIPS.catchChance)} of the time. A pet that left with both bars at ${pct(PETS.careFull / 100)} or more comes back as happy as after a walk.`,
			`There are ${n(TRIP_PLACES.length)} places, with two postcards each. The postcards you have found stay with you, also when the pet does not.`,
		],
	});
}

export function petsPage(): EconomyPage {
	return economyPage("economy-pets", [does(), care(), trips()]);
}
