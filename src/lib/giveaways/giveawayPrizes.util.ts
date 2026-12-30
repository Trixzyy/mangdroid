import { type TestifyClient } from "@core/client";
import { toError, UserFacingError } from "@core/errors";
import { lookAtAccount, wearCosmetic } from "@database/repositories/economyRepository";
import {
	clearWaitingPrize,
	findGiveaway,
	isPrizeDue,
	settlePrize,
	type StoredGiveaway,
} from "@database/repositories/giveawayRepository";
import { findCosmetic, ownsCosmetic } from "@lib/economy/cosmetics.util";
import { handPrize, takeWonPet } from "@lib/economy/giftActions.util";
import { giftBlock } from "@lib/economy/gifts.util";
import { petRefund } from "@lib/economy/pets.util";
import { type Pet } from "@database/models/economy.schema";
import { type Gift } from "@testify/shared";

/** Handing a prize from the economy to whoever won it, without staff having to. */

/** How it went, for the message that names the winners. */
export interface HandedOut {
	/** Bought the same thing after entering, so they were paid what it costs. */
	paid: string[];
	/** Already have a pet, and choose which to keep. */
	waiting: string[];
	/** Could not be reached yet; tried again until it works. */
	late: string[];
}

/** Gives everybody still owed one their prize. It never throws, so winners are named whatever happens to one account. */
export async function handOutPrizes(client: TestifyClient, giveaway: StoredGiveaway): Promise<HandedOut> {
	const handed: HandedOut = { paid: [], waiting: [], late: [] };
	const { gift, guildId, id } = giveaway;
	if (gift === null) return handed;

	for (const userId of giveaway.prizesDue) {
		try {
			// Somebody replaced or erased since is no longer owed anything.
			if (!(await isPrizeDue(giveaway, userId))) continue;
			const result = await handPrize(guildId, userId, id, gift);
			await settlePrize(giveaway, userId, result === "waiting");
			if (result !== "given") handed[result].push(userId);
		} catch (error) {
			handed.late.push(userId);
			client.logger.warn(
				{ err: toError(error), guildId, giveaway: id },
				"[GIVEAWAY] A prize could not be handed over yet. It is tried again in a few minutes.",
			);
		}
	}
	return handed;
}

/** Whether there would be nothing in it for them, since a title or colour can only be owned once. */
export async function alreadyOwns(guildId: string, userId: string, gift: Gift | null): Promise<boolean> {
	if (gift?.kind !== "title" && gift?.kind !== "colour") return false;
	return giftBlock(await lookAtAccount(guildId, userId), gift) === "owned";
}

async function wonGiveaway(
	guildId: string,
	id: string,
	userId: string,
): Promise<{ giveaway: StoredGiveaway; gift: Gift }> {
	const giveaway = await findGiveaway(guildId, id);
	if (giveaway?.gift == null) throw new UserFacingError("That giveaway has been deleted.");
	if (!giveaway.winnerIds.includes(userId))
		throw new UserFacingError("Only the winners of that giveaway can press this.");
	if (giveaway.prizesDue.includes(userId)) {
		throw new UserFacingError("Your prize is still on its way to your account. Try again in a few minutes.");
	}
	return { giveaway, gift: giveaway.gift };
}

/** Puts on the title or colour somebody won, and says its name. */
export async function wearPrize(guildId: string, id: string, userId: string): Promise<string> {
	const { gift } = await wonGiveaway(guildId, id, userId);
	const cosmetic = findCosmetic(gift.id);
	if (cosmetic === undefined || !ownsCosmetic(await lookAtAccount(guildId, userId), cosmetic)) {
		throw new UserFacingError("You no longer have that one.");
	}
	await wearCosmetic(guildId, userId, cosmetic.slot, cosmetic.id);
	return cosmetic.name;
}

export interface PetChoice {
	giveaway: StoredGiveaway;
	won: string;
	/** The pet they have now, and what rehoming it pays; null once they have none. */
	current: Pet | null;
	refund: number;
}

export async function petChoice(guildId: string, id: string, userId: string): Promise<PetChoice> {
	const { giveaway, gift } = await wonGiveaway(guildId, id, userId);
	if (!giveaway.prizesWaiting.includes(userId)) throw new UserFacingError("Your pet has already come home with you.");
	const { pet } = await lookAtAccount(guildId, userId);
	return { giveaway, won: gift.id, current: pet, refund: pet === null ? 0 : petRefund(pet) };
}

/** Brings the won pet home; `over` is the pet the button said it would replace, so another one is never given up. */
export async function collectPet(guildId: string, id: string, userId: string, over: string): Promise<PetChoice> {
	const choice = await petChoice(guildId, id, userId);
	if ((choice.current?.petId ?? "") !== over)
		throw new UserFacingError("Your pet has changed since. Press Collect again.");
	if (!(await takeWonPet(guildId, userId, id, choice.won, choice.current))) {
		throw new UserFacingError("Your pet has changed since. Press Collect again.");
	}
	await clearWaitingPrize(choice.giveaway, userId);
	return choice;
}
