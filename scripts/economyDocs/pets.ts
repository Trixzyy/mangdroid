import { capital, economyPage, type EconomyPage, n, pct, petAt, points, table, topic, wait, word } from "./text";
import { HOUR_MS, PET_TRIPS, PETS } from "@config/constants";
import { careFactor, PERK_TEXT, perksOf } from "@lib/economy/petEffects.util";
import { ALL_PETS } from "@lib/economy/pets.util";
import { haulSize, haulText, TRIP_PLACES, type TripPlace } from "@lib/economy/petTrips.util";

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

const RARITIES = ["Common", "Uncommon", "Rare", "Epic", "Legendary"] as const;

function trips(): string {
	const [lockShop, square] = TRIP_PLACES as readonly [TripPlace, TripPlace];
	const husky = petAt("dog", 65);
	const share = careFactor(65);
	const brings = (place: TripPlace, strength: number): string =>
		haulText(place, haulSize(place, husky.species.rarity, strength)).replaceAll("**", "");
	return topic({
		title: "Pet trips",
		plain: [
			`Send your pet to fetch something. Press **Send on a trip** on its card, or use \`/pet trip\`, and choose one of three places. It is away for ${wait(PET_TRIPS.awayMs)}, and then you press **See what it brought**.`,
			"The places change every day, so you cannot fetch a padlock every time. Each one shows what your pet would bring before you choose, and what there is tomorrow.",
		],
		questions: [
			[
				"When can I get padlocks?",
				`One day in ${word(PET_TRIPS.padlockEvery)}. On the other days your pet can fetch mesos instead.`,
			],
			[
				"Does it still help me while it is out?",
				"Yes, as usual, and you can feed it. Only a walk has to wait until it is back.",
			],
			[
				"What if I forget about it?",
				"Nothing is lost. What it brought waits for as long as it takes, and your pet cannot get lost or hurt.",
			],
			["How do I get more from a trip?", "Look after your pet before it leaves, or adopt a rarer one."],
		],
		nerdy: [
			"What a well-kept pet brings. A part of one is the chance of one more, so 1.4 padlocks is one for certain and a 40% chance of two.",
			table(
				["Place", "Brings", ...RARITIES],
				TRIP_PLACES.map((place) => [
					`${place.emoji} ${place.name.replace("the", "The")}`,
					capital(place.unit[1]),
					...RARITIES.map((rarity) => PET_TRIPS.hauls[place.haul][rarity].toLocaleString("en-US")),
				]),
				[2, 3, 4, 5, 6],
			),
			`The day turns over at midnight UTC. ${capital(lockShop.name)} is open one day in ${word(PET_TRIPS.padlockEvery)} and ${square.name} on all the others, and two of the other four places are open beside it. Everybody has the same three.`,
			"A hunting catch is rolled like one of yours with a Hunting Rifle, and a fish like one from the pier with a Carbon Rod, both without the junk.",
			`A pet brings the same share of a haul as it was giving of its help when it left, and never less than one of anything. One that gives no help at all has to be fed and walked before it can go.`,
			`**Worked example.** A ${husky.species.name} whose lower bar is at 65% gives ${pct(share)} of its help. From ${square.name} it brings ${brings(square, share)} instead of ${brings(square, 1)}, and from ${lockShop.name} ${brings(lockShop, share)}.`,
			`A pet that left with both bars at ${pct(PETS.careFull / 100)} or more comes back as happy as after a walk.`,
		],
	});
}

export function petsPage(): EconomyPage {
	return economyPage("economy-pets", [does(), care(), trips()]);
}
