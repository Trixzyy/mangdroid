import { HOUR_MS, PETS } from "@config/constants";
import { type Pet } from "@database/models/economy.schema";
import { type PetRarity, type PetSpecies } from "@lib/economy/economy.types";

type Species = Omit<PetSpecies, "boost" | "feedCost">;

/** 3% for the cheapest pet up to 30% for the dearest, rising with the logarithm of the price. */
export function boostFor(price: number): number {
	const span = Math.log(PETS.boostTopPrice / PETS.boostBasePrice);
	const share = Math.min(1, Math.max(0, Math.log(price / PETS.boostBasePrice) / span));
	return Math.round(PETS.boostMin + share * (PETS.boostMax - PETS.boostMin));
}

/** A tenth of what the boost earns a casual player in a day, so a well-kept pet never costs more than it returns. */
export function feedCostFor(boost: number): number {
	return Math.max(PETS.feedMin, Math.round((PETS.casualDailyEarnings * boost * PETS.feedShare) / 100));
}

function species(entry: Species): PetSpecies {
	const boost = boostFor(entry.price);
	return { ...entry, boost, feedCost: feedCostFor(boost) };
}

export const PETS_BY_RARITY: Record<Lowercase<PetRarity>, readonly PetSpecies[]> = {
	common: [
		species({
			id: "hamster",
			name: "Fennec",
			description: "A tiny desert fox with ears bigger than its head",
			price: 1000,
			emoji: "🦊",
			allowance: 0,
			rarity: "Common",
		}),
		species({
			id: "goldfish",
			name: "Bunny",
			description: "A soft, bouncy bun who thumps when it wants attention",
			price: 1500,
			emoji: "🐰",
			allowance: 0,
			rarity: "Common",
		}),
		species({
			id: "guinea_pig",
			name: "Raccoon",
			description: "A masked little bandit who brings you shiny things",
			price: 2000,
			emoji: "🦝",
			allowance: 0,
			rarity: "Common",
		}),
		species({
			id: "budgie",
			name: "Otter",
			description: "A playful swimmer who holds your paw while it naps",
			price: 3000,
			emoji: "🦦",
			allowance: 0,
			rarity: "Common",
		}),
		species({
			id: "turtle",
			name: "Red Panda",
			description: "A fluffy tree climber with a striped tail",
			price: 5000,
			emoji: "🐼",
			allowance: 0,
			rarity: "Common",
		}),
	],
	uncommon: [
		species({
			id: "rabbit",
			name: "Fox",
			description: "A clever fox with a sharp nose for hidden treasure",
			price: 7500,
			emoji: "🦊",
			allowance: 0,
			rarity: "Uncommon",
		}),
		species({
			id: "ferret",
			name: "Skunk",
			description: "A striped sweetheart nobody dares to bother",
			price: 9000,
			emoji: "🦨",
			allowance: 0,
			rarity: "Uncommon",
		}),
		species({
			id: "cockatiel",
			name: "Deer",
			description: "A gentle deer with quick hooves and soft eyes",
			price: 10_000,
			emoji: "🦌",
			allowance: 0,
			rarity: "Uncommon",
		}),
		species({
			id: "hedgehog",
			name: "Bob",
			description: "A weird little alien who hums at the fridge and blinks sideways",
			price: 12_000,
			emoji: "👽",
			allowance: 0,
			rarity: "Uncommon",
		}),
		species({
			id: "gecko",
			name: "Kobold",
			description: "A small scaly tinkerer who loves hoarding mesos",
			price: 15_000,
			emoji: "🦎",
			allowance: 0,
			rarity: "Uncommon",
		}),
	],
	rare: [
		species({
			id: "cat",
			name: "Lynx",
			description: "A tufted wild cat who watches over your things",
			price: 20_000,
			emoji: "🐈",
			allowance: 0,
			rarity: "Rare",
		}),
		species({
			id: "dog",
			name: "Husky",
			description: "A loyal, loud husky who never stops talking",
			price: 25_000,
			emoji: "🐕",
			allowance: 0,
			rarity: "Rare",
		}),
		species({
			id: "parrot",
			name: "Gryphon",
			description: "Half eagle, half lion, all heart",
			price: 30_000,
			emoji: "🦅",
			allowance: 0,
			rarity: "Rare",
		}),
		species({
			id: "snake",
			name: "Naga",
			description: "A graceful serpent who guards what is yours",
			price: 40_000,
			emoji: "🐍",
			allowance: 0,
			rarity: "Rare",
		}),
		species({
			id: "fox",
			name: "Kitsune",
			description: "A many-tailed fox spirit with a little magic",
			price: 50_000,
			emoji: "🦊",
			allowance: 0,
			rarity: "Rare",
		}),
	],
	epic: [
		species({
			id: "monkey",
			name: "Sergal",
			description: "A wedge-headed sergal, quick on its feet",
			price: 75_000,
			emoji: "🦈",
			allowance: 100,
			rarity: "Epic",
		}),
		species({
			id: "penguin",
			name: "Avali",
			description: "A small, fluffy avali who loves the cold and its pack",
			price: 90_000,
			emoji: "🐦",
			allowance: 125,
			rarity: "Epic",
		}),
		species({
			id: "panda",
			name: "Snow Leopard",
			description: "A silent mountain cat with a long, thick tail",
			price: 100_000,
			emoji: "🐆",
			allowance: 150,
			rarity: "Epic",
		}),
		species({
			id: "koala",
			name: "Wyvern",
			description: "A winged little dragon cousin who hoards snacks",
			price: 120_000,
			emoji: "🐲",
			allowance: 175,
			rarity: "Epic",
		}),
		species({
			id: "wolf",
			name: "Dire Wolf",
			description: "A huge, loyal wolf who runs with your crew",
			price: 150_000,
			emoji: "🐺",
			allowance: 200,
			rarity: "Epic",
		}),
	],
	legendary: [
		species({
			id: "lion",
			name: "Lion",
			description: "A proud lion with a golden mane",
			price: 200_000,
			emoji: "🦁",
			allowance: 200,
			rarity: "Legendary",
		}),
		species({
			id: "tiger",
			name: "Protogen",
			description: "A visor-faced cyborg who boops back",
			price: 300_000,
			emoji: "🤖",
			allowance: 225,
			rarity: "Legendary",
		}),
		species({
			id: "dragon",
			name: "Dragon",
			description: "A mighty dragon sitting on a growing hoard",
			price: 500_000,
			emoji: "🐉",
			allowance: 250,
			rarity: "Legendary",
		}),
		species({
			id: "unicorn",
			name: "Kirin",
			description: "A sacred, scaled beast that brings good luck",
			price: 750_000,
			emoji: "🦄",
			allowance: 275,
			rarity: "Legendary",
		}),
		species({
			id: "phoenix",
			name: "Phoenix",
			description: "A firebird that rises from its own ashes",
			price: 1_000_000,
			emoji: "🔥",
			allowance: 300,
			rarity: "Legendary",
		}),
	],
};

/** What rehoming pays back: half the price, and nothing for a pet that was given or won. */
export function petRefund(pet: Pick<Pet, "petId" | "gift">): number {
	return pet.gift === true || pet.petId === null ? 0 : Math.floor((findPet(pet.petId)?.price ?? 0) / 2);
}

/** What each species was called before, so a pet nobody renamed takes its new name. */
const FORMER_NAMES: Readonly<Record<string, string | readonly string[]>> = {
	hamster: "Hamster",
	goldfish: "Goldfish",
	guinea_pig: "Guinea Pig",
	budgie: "Budgie",
	turtle: "Turtle",
	rabbit: "Rabbit",
	ferret: "Ferret",
	cockatiel: "Cockatiel",
	hedgehog: ["Hedgehog", "Hyena"],
	gecko: "Gecko",
	cat: "Cat",
	dog: "Dog",
	parrot: "Parrot",
	snake: "Snake",
	fox: "Fox",
	monkey: "Monkey",
	penguin: "Penguin",
	panda: "Panda",
	koala: "Koala",
	wolf: "Wolf",
	tiger: "Tiger",
	unicorn: "Unicorn",
};

export const ALL_PETS: readonly PetSpecies[] = Object.values(PETS_BY_RARITY).flat();

export function findPet(id: string): PetSpecies | undefined {
	return ALL_PETS.find((pet) => pet.id === id);
}

/** The name and emoji to show: a stored name that is only the species' old name becomes its new one. */
export function petLook(pet: { petId: string | null; name?: string | null; emoji?: string | null }): {
	name: string;
	emoji: string;
} {
	const kind = pet.petId === null ? undefined : findPet(pet.petId);
	const stored = pet.name ?? null;
	const former = [FORMER_NAMES[pet.petId ?? ""] ?? []].flat();
	const renamedByOwner = stored !== null && !former.includes(stored) && stored !== kind?.name;
	return {
		name: renamedByOwner ? stored : (kind?.name ?? stored ?? "Your pet"),
		emoji: kind?.emoji ?? pet.emoji ?? "🐾",
	};
}

interface PetStatus {
	mood: string;
	emoji: string;
	needsFood: boolean;
	needsWalk: boolean;
}

/** Happiness and hunger fall a couple of points an hour since they were last topped up. */
/** A pet stored before a field existed has no date there, which counts as no decay rather than a crash. */
export function decayValue(current: number, since: Date | null | undefined, now: number = Date.now()): number {
	if (since === null || since === undefined || Number.isNaN(since.getTime())) return current;
	const hours = Math.floor((now - since.getTime()) / HOUR_MS);
	return Math.max(0, Math.min(100, current - hours * PETS.decayPerHour));
}

type Meters = Pick<Pet, "happiness" | "hunger" | "lastFed" | "lastWalked"> & { purchasedAt?: Date | null };

/** Happiness and fullness now; a pet never fed or walked has been falling since it was adopted. */
export function petMeters(pet: Meters, now: number = Date.now()): { happiness: number; hunger: number } {
	return {
		happiness: decayValue(pet.happiness, pet.lastWalked ?? pet.purchasedAt, now),
		hunger: decayValue(pet.hunger, pet.lastFed ?? pet.purchasedAt, now),
	};
}

export function petStatus(happiness: number, hunger: number): PetStatus {
	if (hunger <= 20) return { mood: "Starving", emoji: "\u{1f628}", needsFood: true, needsWalk: false };
	if (happiness <= 20) return { mood: "Miserable", emoji: "\u{1f622}", needsFood: false, needsWalk: true };
	if (hunger <= 50) return { mood: "Hungry", emoji: "\u{1f37d}️", needsFood: true, needsWalk: false };
	if (happiness <= 50) return { mood: "Bored", emoji: "\u{1f610}", needsFood: false, needsWalk: true };
	return { mood: "Happy", emoji: "\u{1f60a}", needsFood: false, needsWalk: false };
}
