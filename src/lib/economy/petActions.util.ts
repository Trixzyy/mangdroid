import { DAY_MS, PET_TRIPS, PETS, QUESTS } from "@config/constants";
import { strings } from "@config/strings";
import { UserFacingError } from "@core/errors";
import { type Pet } from "@database/models/economy.schema";
import {
	addInventoryItem,
	adjustWallet,
	debitWallet,
	lookAtAccount,
	sendPetOut,
	updatePet,
	welcomePetHome,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { groupsOf } from "@lib/discord/card.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { facilityLevel, petFoodPrice } from "@lib/economy/facilities.util";
import { bagCatches } from "@lib/economy/gatherActions.util";
import { type Catch } from "@lib/economy/gathering.util";
import { petCard, tripScreen } from "@lib/economy/petCard.util";
import { careOf, petEffects } from "@lib/economy/petEffects.util";
import { findPet, petLook, petMeters } from "@lib/economy/pets.util";
import { openPlaces, placeOf, rollTrip, tripState } from "@lib/economy/petTrips.util";
import { progressNote, recordProgress } from "@lib/economy/questActions.util";
import { nextQuestDay } from "@lib/economy/quests.util";
import { findItem } from "@lib/economy/shop.util";
import { discordTime, escapeMarkdown, formatMesos } from "@lib/format/format.util";

/** Feeding, walking, sending out and looking at a pet, as `/pet` and the buttons on its card both do them. */

export const NO_PET = "You do not have a pet yet. Adopt one with `/pet shop`.";
export const PET_GONE = "Your pet has just been rehomed, so nothing changed.";

const TRIP_CHANGED = "Your pet has just come or gone. Look again with `/pet view`.";

const FEED_COST = 50;

function nameOf(pet: Pet): string {
	const { emoji, name } = petLook(pet);
	return `${emoji} **${escapeMarkdown(name)}**`;
}

async function ownPet(
	guildId: string,
	userId: string,
): Promise<{ pet: Pet; petId: string; wallet: number; food: number }> {
	const { pet, wallet, businesses } = await lookAtAccount(guildId, userId);
	if (!pet?.petId) throw new UserFacingError(NO_PET);
	const food = petFoodPrice(findPet(pet.petId)?.feedCost ?? FEED_COST, facilityLevel(businesses, "restaurant"));
	return { pet, petId: pet.petId, wallet, food };
}

export async function readPetCard(guildId: string, userId: string, note?: string): Promise<ContainerMessage> {
	const { pet, food } = await ownPet(guildId, userId);
	const { petStrength } = await getTuning(guildId);
	return petCard(pet, Date.now(), petStrength, userId, { note, food });
}

/** Paid for first, and handed back if the pet went meanwhile. */
export async function feedPet(guildId: string, userId: string): Promise<string> {
	const { pet, petId, wallet, food: cost } = await ownPet(guildId, userId);

	const paid = cost === 0 || (await debitWallet(guildId, userId, cost, "pet-food"));
	if (!paid) throw new UserFacingError(strings.economy.insufficientWallet(cost - wallet));

	if (!(await updatePet(guildId, userId, petId, { hunger: 100, lastFed: new Date() }))) {
		if (cost > 0) await adjustWallet(guildId, userId, cost, "pet-food-back");
		throw new UserFacingError(PET_GONE);
	}

	const hungry = petMeters(pet).hunger < QUESTS.careBelow;
	const note = hungry ? progressNote(await recordProgress(guildId, userId, "feed")) : "";
	return (
		`You fed ${petLook(pet).emoji} **${petLook(pet).name}** ${cost === 0 ? "from your Restaurant, for free" : `for ${formatMesos(cost, { bold: true })}`}.` +
		(note === "" ? "" : `\n\n${note}`)
	);
}

export async function walkPet(guildId: string, userId: string): Promise<string> {
	const { pet, petId } = await ownPet(guildId, userId);
	const trip = tripState(pet, Date.now());
	if (trip.kind === "away") {
		throw new UserFacingError(
			`${nameOf(pet)} is at **${placeOf(trip.trip).name}** and comes back ${discordTime(trip.backAt, "R")}.`,
		);
	}
	const happiness = 100;

	if (!(await updatePet(guildId, userId, petId, { happiness, lastWalked: new Date() }))) {
		throw new UserFacingError(PET_GONE);
	}

	const bored = petMeters(pet).happiness < QUESTS.careBelow;
	const note = bored ? progressNote(await recordProgress(guildId, userId, "walk")) : "";
	return (
		`You took ${petLook(pet).emoji} **${petLook(pet).name}** out. Happiness is now **${String(happiness)}%**.` +
		(note === "" ? "" : `\n\n${note}`)
	);
}

/** The places to choose from when the pet can go, and otherwise its card, after seeing it home if it is back. */
export async function openTrips(
	guildId: string,
	userId: string,
	roll: () => number = Math.random,
	now = Date.now(),
): Promise<ContainerMessage> {
	const { pet } = await ownPet(guildId, userId);
	const state = tripState(pet, now);
	if (state.kind === "back") return readPetCard(guildId, userId, await seePetHome(guildId, userId, roll, now));
	if (state.kind !== "home") return readPetCard(guildId, userId);
	return tripScreen(pet, now, (await getTuning(guildId)).petStrength, userId);
}

export async function sendPet(guildId: string, userId: string, placeId: string, now = Date.now()): Promise<string> {
	const { pet, petId } = await ownPet(guildId, userId);
	const place = openPlaces(now).find((entry) => entry.id === placeId);
	if (place === undefined) {
		throw new UserFacingError("That place is not open today. `/pet trip` shows where your pet can go.");
	}
	const { petStrength } = await getTuning(guildId);
	const strength = petEffects(pet, now, petStrength)?.strength ?? 0;
	if (strength === 0) {
		throw new UserFacingError("Your pet is too neglected to go. Feed it and take it for a walk first.");
	}
	const trip = { leftAt: new Date(now), place: place.id, strength };
	const dayStart = new Date(nextQuestDay(now) - DAY_MS);
	if (!(await sendPetOut(guildId, userId, petId, trip, dayStart))) throw new UserFacingError(TRIP_CHANGED);
	return `${nameOf(pet)} left for **${place.name}** and comes back ${discordTime(new Date(now + PET_TRIPS.awayMs), "R")}.`;
}

/** Takes what the pet brought. The trip is claimed first, so two presses at once are given it once. */
export async function seePetHome(
	guildId: string,
	userId: string,
	roll: () => number = Math.random,
	now = Date.now(),
): Promise<string> {
	const { pet, petId } = await ownPet(guildId, userId);
	const state = tripState(pet, now);
	if (state.kind !== "back") throw new UserFacingError(TRIP_CHANGED);

	const { trip } = state;
	const { place, amount, text, catches } = rollTrip(trip, findPet(petId)?.rarity ?? "Common", roll);
	const cheered =
		careOf(pet, trip.leftAt.getTime()) >= PETS.careFull && petMeters(pet, now).happiness < QUESTS.careBelow;
	const home = {
		mesos: place.haul === "mesos" ? amount : 0,
		bait: place.haul === "bait" ? amount : 0,
		...(cheered ? { walkedAt: new Date(now) } : {}),
	};
	if (!(await welcomePetHome(guildId, userId, petId, trip.leftAt, home))) throw new UserFacingError(TRIP_CHANGED);

	const item = place.itemId === undefined ? undefined : findItem(place.itemId);
	if (item !== undefined) {
		const { id: itemId, name, emoji } = item;
		await addInventoryItem(guildId, userId, { itemId, name, emoji, quantity: amount });
	}
	const { soldFor, news } = await bagCatches(guildId, userId, catches, roll);
	const quest = cheered ? progressNote(await recordProgress(guildId, userId, "walk")) : "";
	return groupsOf(
		`${nameOf(pet)} is back from **${place.name}** with ${text}.`,
		catches.length > 0 && caughtText(catches, soldFor),
		...news,
		cheered && "It came back happy.",
		quest,
	);
}

function caughtText(catches: readonly Catch[], soldFor: number): string {
	const counts = new Map<Catch, number>();
	for (const caught of catches) counts.set(caught, (counts.get(caught) ?? 0) + 1);
	const names = [...counts].map(
		([caught, count]) => `${caught.emoji} ${caught.name}${count === 1 ? "" : ` ×${String(count)}`}`,
	);
	const full = soldFor > 0 ? ` Your bag is full, so some sold for ${formatMesos(soldFor, { bold: true })}.` : "";
	return `${names.join(", ")}.${full}`;
}
