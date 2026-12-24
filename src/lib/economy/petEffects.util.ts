import { ECONOMY, type EconomyCooldownKey, HEIST_GEAR, PETS } from "@config/constants";
import { type Pet } from "@database/models/economy.schema";
import { type PetRarity, type PetSpecies } from "@lib/economy/economy.types";
import { findPet, petMeters } from "@lib/economy/pets.util";
import { prestigeShare } from "@lib/economy/quests.util";
import { cooldownOf, heistChance } from "@lib/economy/rewards.util";
import { type ServerTuning } from "@testify/shared";

/** What a pet does for its owner right now, from its species, how well it is kept and the server's pet strength. */

export const PET_PERKS = ["finder", "guard", "swift", "generous"] as const;

export type PetPerk = (typeof PET_PERKS)[number];

const RANK: Record<PetRarity, number> = { Common: 0, Uncommon: 1, Rare: 2, Epic: 3, Legendary: 4 };

/** Each rarity brings one more perk and keeps the ones below it. */
const PERK_FROM: Record<PetPerk, PetRarity> = {
	finder: "Uncommon",
	guard: "Rare",
	swift: "Epic",
	generous: "Legendary",
};

export const PERK_TEXT: Record<PetPerk, { name: string; does: string }> = {
	finder: { name: "Finder", does: "an extra catch now and then" },
	guard: { name: "Guard", does: "stops part of every robbery" },
	swift: { name: "Swift", does: "shorter fishing, hunting and scouting cooldowns" },
	generous: { name: "Generous", does: "a bigger daily" },
};

/** The most of a robbery a guard can stop, however strong a server makes pets. */
const GUARD_CEILING = 0.9;

export type StoredPet = Pick<Pet, "petId" | "happiness" | "hunger" | "lastFed" | "lastWalked"> & {
	purchasedAt?: Date | null;
};

export interface PetEffects {
	species: PetSpecies;
	/** The lower of happiness and fullness, now. */
	care: number;
	/** 0 to 1: how much of its effect the pet is giving, from its care and the server's strength. */
	strength: number;
	/** Percent added to work, gathering and scouting pay. */
	boost: number;
	perks: PetPerk[];
	finderChance: number;
	guardShare: number;
	swiftShare: number;
	generousShare: number;
	/** Added to a heist's chance of success, as a fraction. */
	heistBonus: number;
	/** Coins an hour before the server's passive rate. */
	allowance: number;
}

export function perksOf(rarity: PetRarity): PetPerk[] {
	return PET_PERKS.filter((perk) => RANK[rarity] >= RANK[PERK_FROM[perk]]);
}

export function careOf(pet: StoredPet, now: number): number {
	const { happiness, hunger } = petMeters(pet, now);
	return Math.min(happiness, hunger);
}

/** Full at `careFull`, nothing at `careNone`, and a straight line between, so neglect fades the effect gradually. */
export function careFactor(care: number): number {
	return Math.min(1, Math.max(0, (care - PETS.careNone) / (PETS.careFull - PETS.careNone)));
}

/** Null without a pet, or with one whose species the bot no longer has. */
export function petEffects(pet: StoredPet | null | undefined, now: number, petStrength = 100): PetEffects | null {
	const petId = pet?.petId ?? null;
	if (pet === null || pet === undefined || petId === null) return null;
	const species = findPet(petId);
	if (species === undefined) return null;

	const care = careOf(pet, now);
	const strength = careFactor(care) * (petStrength / 100);
	const perks = perksOf(species.rarity);
	const has = (perk: PetPerk): boolean => perks.includes(perk);

	return {
		species,
		care,
		strength,
		boost: species.boost * strength,
		perks,
		finderChance: has("finder") ? Math.min(1, PETS.finderChance * strength) : 0,
		guardShare: has("guard") ? Math.min(GUARD_CEILING, PETS.guardShare * strength) : 0,
		swiftShare: has("swift") ? Math.min(0.5, PETS.swiftShare * strength) : 0,
		generousShare: has("generous") ? PETS.generousShare * strength : 0,
		heistBonus: PETS.heistBonus[species.rarity] * strength,
		allowance: Math.floor(species.allowance * strength),
	};
}

/** An amount with the pet's boost and any prestige on top, rounded down. */
export function boosted(amount: number, effects: PetEffects | null, prestige = 0): number {
	const share = (effects?.boost ?? 0) / 100 + prestigeShare(prestige);
	if (share <= 0) return amount;
	return Math.floor(amount * (1 + share));
}

/** The crew's own odds plus every member's pet, capped below a sure thing. */
export function heistChanceWithPets(crewSize: number, petBonuses: readonly number[]): number {
	const pets = petBonuses.reduce((sum, bonus) => sum + bonus, 0);
	return Math.min(PETS.heistChanceCap, heistChance(crewSize) + pets);
}

/**
 * What gear adds to odds already counted with pets, and its price for that: 5% of every stake together for the whole
 * three points, and less when the cap leaves room for less, so nobody pays for points they do not get.
 */
export function gearFor(odds: number, stake: number, crewSize: number): { bonus: number; price: number } {
	const room = Math.max(0, PETS.heistChanceCap - odds);
	const bonus = Math.min(HEIST_GEAR.bonus, room);
	// Rounded to a hundredth of a point, or a crew at the cap would pay for a leftover of the arithmetic.
	const points = Math.round(bonus * 10_000) / 10_000;
	return {
		bonus: points,
		price: Math.ceil(Math.round(stake * crewSize * HEIST_GEAR.potShare * (points / HEIST_GEAR.bonus) * 100) / 100),
	};
}

/** The most gear can cost for this stake, held from the buyer until the crew is complete. */
export function gearHold(stake: number): number {
	return gearFor(0, stake, ECONOMY.heistMaxPlayers).price;
}

/** A percentage for people to read: whole numbers, or one decimal under ten. */
export function percentText(value: number): string {
	const rounded = value < 10 ? Math.round(value * 10) / 10 : Math.round(value);
	return `${String(rounded)}%`;
}

const SWIFT_KEYS = new Set<EconomyCooldownKey>(["fish", "hunt", "scout"]);

/** A cooldown at the server's pace, shortened for fishing, hunting and scouting by a swift pet. */
export function petWait(
	key: EconomyCooldownKey,
	tuning: Pick<ServerTuning, "paceRate">,
	effects: PetEffects | null,
): number {
	const wait = cooldownOf(key, tuning);
	if (effects === null || !SWIFT_KEYS.has(key)) return wait;
	return Math.round(wait * (1 - effects.swiftShare));
}
