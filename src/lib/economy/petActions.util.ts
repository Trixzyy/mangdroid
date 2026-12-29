import { QUESTS } from "@config/constants";
import { strings } from "@config/strings";
import { UserFacingError } from "@core/errors";
import { type Pet } from "@database/models/economy.schema";
import { adjustWallet, debitWallet, lookAtAccount, updatePet } from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { petCard } from "@lib/economy/petCard.util";
import { findPet, petLook, petMeters } from "@lib/economy/pets.util";
import { progressNote, recordProgress } from "@lib/economy/questActions.util";
import { formatMesos } from "@lib/format/format.util";

/** Feeding, walking and looking at a pet, as `/pet` and the buttons on its card both do them. */

export const NO_PET = "You do not have a pet yet. Adopt one with `/pet shop`.";
export const PET_GONE = "Your pet has just been rehomed, so nothing changed.";

const FEED_COST = 50;

async function ownPet(guildId: string, userId: string): Promise<{ pet: Pet; petId: string; wallet: number }> {
	const { pet, wallet } = await lookAtAccount(guildId, userId);
	if (!pet?.petId) throw new UserFacingError(NO_PET);
	return { pet, petId: pet.petId, wallet };
}

export async function readPetCard(guildId: string, userId: string, note?: string): Promise<ContainerMessage> {
	const { pet } = await ownPet(guildId, userId);
	const { petStrength } = await getTuning(guildId);
	return petCard(pet, Date.now(), petStrength, userId, note);
}

/** Paid for first, and handed back if the pet went meanwhile. */
export async function feedPet(guildId: string, userId: string): Promise<string> {
	const { pet, petId, wallet } = await ownPet(guildId, userId);
	const cost = findPet(petId)?.feedCost ?? FEED_COST;

	const paid = await debitWallet(guildId, userId, cost, "pet-food");
	if (!paid) throw new UserFacingError(strings.economy.insufficientWallet(cost - wallet));

	if (!(await updatePet(guildId, userId, petId, { hunger: 100, lastFed: new Date() }))) {
		await adjustWallet(guildId, userId, cost, "pet-food-back");
		throw new UserFacingError(PET_GONE);
	}

	const hungry = petMeters(pet).hunger < QUESTS.careBelow;
	const note = hungry ? progressNote(await recordProgress(guildId, userId, "feed")) : "";
	return (
		`You fed ${petLook(pet).emoji} **${petLook(pet).name}** for ${formatMesos(cost, { bold: true })}.` +
		(note === "" ? "" : `\n\n${note}`)
	);
}

export async function walkPet(guildId: string, userId: string): Promise<string> {
	const { pet, petId } = await ownPet(guildId, userId);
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
