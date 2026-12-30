import { PET_TRIPS, PETS, QUESTS } from "@config/constants";
import { strings } from "@config/strings";
import { UserFacingError } from "@core/errors";
import { type Pet } from "@database/models/economy.schema";
import {
	adjustWallet,
	debitWallet,
	lookAtAccount,
	sendPetOut,
	updatePet,
	welcomePetHome,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { facilityLevel, petFoodPrice } from "@lib/economy/facilities.util";
import { bagCatches } from "@lib/economy/gatherActions.util";
import { petCard } from "@lib/economy/petCard.util";
import { careOf } from "@lib/economy/petEffects.util";
import { findPet, petLook, petMeters } from "@lib/economy/pets.util";
import { rollTrip, tripState } from "@lib/economy/petTrips.util";
import { progressNote, recordProgress } from "@lib/economy/questActions.util";
import { discordTime, escapeMarkdown, formatMesos } from "@lib/format/format.util";

/** Feeding, walking, sending out and looking at a pet, as `/pet` and the buttons on its card both do them. */

export const NO_PET = "You do not have a pet yet. Adopt one with `/pet shop`.";
export const PET_GONE = "Your pet has just been rehomed, so nothing changed.";

const TRIP_CHANGED = "Your pet has just come or gone. Look again with `/pet view`.";

const FEED_COST = 50;

function awayText(pet: Pet, backAt: Date): string {
	return `**${escapeMarkdown(petLook(pet).name)}** is out on a trip and comes back ${discordTime(backAt, "R")}.`;
}

async function ownPet(
	guildId: string,
	userId: string,
): Promise<{ pet: Pet; petId: string; wallet: number; food: number; postcards: readonly string[] }> {
	const { pet, wallet, businesses, postcards = [] } = await lookAtAccount(guildId, userId);
	if (!pet?.petId) throw new UserFacingError(NO_PET);
	const food = petFoodPrice(findPet(pet.petId)?.feedCost ?? FEED_COST, facilityLevel(businesses, "restaurant"));
	return { pet, petId: pet.petId, wallet, food, postcards };
}

export async function readPetCard(guildId: string, userId: string, note?: string): Promise<ContainerMessage> {
	const { pet, food, postcards } = await ownPet(guildId, userId);
	const { petStrength } = await getTuning(guildId);
	return petCard(pet, Date.now(), petStrength, userId, { note, food, postcards });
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
	if (trip.kind === "away") throw new UserFacingError(awayText(pet, trip.backAt));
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

/** Sees the pet home if it is waiting with a postcard, and otherwise sends it out. */
export async function tripPet(
	guildId: string,
	userId: string,
	roll: () => number = Math.random,
	now = Date.now(),
): Promise<string> {
	const { pet, petId } = await ownPet(guildId, userId);
	const name = `${petLook(pet).emoji} **${escapeMarkdown(petLook(pet).name)}**`;
	const trip = tripState(pet, now);
	if (trip.kind === "away") throw new UserFacingError(awayText(pet, trip.backAt));
	if (trip.kind === "resting") {
		throw new UserFacingError(
			`**${escapeMarkdown(petLook(pet).name)}** is resting after its last trip and can go again ${discordTime(trip.nextAt, "R")}.`,
		);
	}
	if (trip.kind === "home") {
		if (!(await sendPetOut(guildId, userId, petId, new Date(now)))) throw new UserFacingError(TRIP_CHANGED);
		return `${name} is off on a trip and comes back ${discordTime(new Date(now + PET_TRIPS.awayMs), "R")}.`;
	}

	const { place, card, bait, caught } = rollTrip([roll(), roll(), roll()]);
	const cheered =
		careOf(pet, trip.leftAt.getTime()) >= PETS.careFull && petMeters(pet, now).happiness < QUESTS.careBelow;
	const home = { place: place.id, bait, ...(cheered ? { walkedAt: new Date(now) } : {}) };
	if (!(await welcomePetHome(guildId, userId, petId, trip.leftAt, home))) throw new UserFacingError(TRIP_CHANGED);

	const { soldFor, news } = await bagCatches(guildId, userId, caught === undefined ? [] : [caught], roll);
	const quest = cheered ? progressNote(await recordProgress(guildId, userId, "walk")) : "";
	const brought =
		caught !== undefined
			? soldFor > 0
				? `It carried a ${caught.name} home. Your bag is full, so that sold for ${formatMesos(soldFor, { bold: true })}.`
				: `It carried a ${caught.name} home, which is in your bag.`
			: bait > 0
				? `It found **${String(bait)} pieces of bait** for you.`
				: "";
	return [
		`${name} is home, with a postcard from **${place.name}**.`,
		`> ${card}`,
		[brought, cheered && "It came back happy."].filter(Boolean).join(" "),
		...news,
		quest,
	]
		.filter((line) => line !== "")
		.join("\n\n");
}
