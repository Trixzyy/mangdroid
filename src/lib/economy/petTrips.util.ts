import { DAY_MS, PET_TRIPS } from "@config/constants";
import { type Pet, type PetTrip } from "@database/models/economy.schema";
import { type PetRarity } from "@lib/economy/economy.types";
import { BAIT_EMOJI, type Catch, type LootTable, rollCatch } from "@lib/economy/gathering.util";
import { percentText } from "@lib/economy/petEffects.util";
import { nextQuestDay } from "@lib/economy/quests.util";
import { formatMesos, formatNumber } from "@lib/format/format.util";

/** Where a pet can be sent, which places are open on a day, and what it brings back, with the rolls passed in. */

type Haul = keyof typeof PET_TRIPS.hauls;

export interface TripPlace {
	id: string;
	name: string;
	emoji: string;
	haul: Haul;
	/** What it brings, as one and as several. */
	unit: readonly [one: string, many: string];
	/** The item it brings, or the table its catches are rolled on; mesos and bait are neither. */
	itemId?: string;
	table?: LootTable;
}

const LOCK_SHOP: TripPlace = {
	id: "lock_shop",
	name: "the lock shop",
	emoji: "🔒",
	haul: "padlocks",
	unit: ["padlock", "padlocks"],
	itemId: "padlock",
};

const TOWN_SQUARE: TripPlace = {
	id: "town_square",
	name: "the town square",
	emoji: "⛲",
	haul: "mesos",
	unit: ["meso", "mesos"],
};

/** Two of these are open beside the lock shop or the town square. */
const OTHERS: readonly [TripPlace, TripPlace, TripPlace, TripPlace] = [
	{ id: "tackle_shop", name: "the tackle shop", emoji: BAIT_EMOJI, haul: "bait", unit: ["bait", "bait"] },
	{
		id: "woods",
		name: "the woods",
		emoji: "🌲",
		haul: "hunt",
		unit: ["hunting catch", "hunting catches"],
		table: "rifle",
	},
	{ id: "harbour", name: "the harbour", emoji: "⚓", haul: "fish", unit: ["fish", "fish"], table: "carbon" },
	{
		id: "mango_grove",
		name: "the mango grove",
		emoji: "🥭",
		haul: "smoothies",
		unit: ["Mango Smoothie", "Mango Smoothies"],
		itemId: "mango_smoothie",
	},
];

export const TRIP_PLACES: readonly TripPlace[] = [LOCK_SHOP, TOWN_SQUARE, ...OTHERS];

/** Every pair of the others, ordered so that no pair follows itself. */
const PAIRS = [
	[0, 1],
	[2, 3],
	[0, 2],
	[1, 3],
	[0, 3],
	[1, 2],
] as const;

/** The three places open on the UTC day of `now`, the same for everybody. */
export function openPlaces(now: number): TripPlace[] {
	const day = Math.floor(now / DAY_MS);
	const first = day % PET_TRIPS.padlockEvery === 0 ? LOCK_SHOP : TOWN_SQUARE;
	// One step further each round, or a padlock day would always have the same places beside it.
	const [one, two] = PAIRS[(day + Math.floor(day / PAIRS.length)) % PAIRS.length]!;
	return [first, OTHERS[one], OTHERS[two]];
}

/** The place a stored trip went to; one that no longer exists counts as the town square. */
export function placeOf({ place }: Pick<PetTrip, "place">): TripPlace {
	return TRIP_PLACES.find((entry) => entry.id === place) ?? TOWN_SQUARE;
}

export type TripState =
	| { kind: "home" }
	/** Home and seen, but it has had its trip for today. */
	| { kind: "resting"; nextAt: Date }
	| { kind: "away"; trip: PetTrip; backAt: Date }
	/** Back, with something nobody has taken yet. */
	| { kind: "back"; trip: PetTrip };

export function tripState({ trip }: Pick<Pet, "trip">, now: number): TripState {
	if (!trip) return { kind: "home" };
	const leftAt = new Date(trip.leftAt).getTime();
	if (!trip.welcomed) {
		const backAt = leftAt + PET_TRIPS.awayMs;
		return now < backAt ? { kind: "away", trip, backAt: new Date(backAt) } : { kind: "back", trip };
	}
	const nextAt = nextQuestDay(leftAt);
	return now < nextAt ? { kind: "resting", nextAt: new Date(nextAt) } : { kind: "home" };
}

/** What a pet brings for certain, and the chance of one more. */
export interface HaulSize {
	sure: number;
	chance: number;
}

/** Scaled by how well the pet is kept, but never less than one, so no trip is for nothing. */
export function haulSize(place: TripPlace, rarity: PetRarity, strength: number): HaulSize {
	const hundredths = Math.max(100, Math.round(PET_TRIPS.hauls[place.haul][rarity] * strength * 100));
	const sure = Math.floor(hundredths / 100);
	return { sure, chance: place.haul === "mesos" ? 0 : (hundredths % 100) / 100 };
}

function amountText(place: TripPlace, amount: number): string {
	if (place.haul === "mesos") return formatMesos(amount, { bold: true });
	return `**${formatNumber(amount)} ${place.unit[amount === 1 ? 0 : 1]}**`;
}

/** "**1 padlock**, and a 40% chance of a second", so the choice is made knowing what it is for. */
export function haulText(place: TripPlace, { sure, chance }: HaulSize): string {
	return amountText(place, sure) + (chance === 0 ? "" : `, and a ${percentText(chance * 100)} chance of one more`);
}

export interface TripFind {
	place: TripPlace;
	amount: number;
	text: string;
	catches: Catch[];
}

export function rollTrip(trip: Pick<PetTrip, "place" | "strength">, rarity: PetRarity, roll: () => number): TripFind {
	const place = placeOf(trip);
	const { sure, chance } = haulSize(place, rarity, trip.strength);
	const amount = sure + (chance > 0 && roll() < chance ? 1 : 0);
	const { table } = place;
	const catches = table === undefined ? [] : Array.from({ length: amount }, () => rollCatch(table, roll(), true));
	return { place, amount, text: amountText(place, amount), catches };
}
