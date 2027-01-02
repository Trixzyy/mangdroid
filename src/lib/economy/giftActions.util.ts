import { UserFacingError } from "@core/errors";
import { type EconomyAccount, type Pet } from "@database/models/economy.schema";
import {
	addInventoryItem,
	adjustWallet,
	getOrCreateAccount,
	giveCosmetic,
	givePet,
	lookAtAccount,
	payPrize,
} from "@database/repositories/economyRepository";
import { giftBlock, giftName, giftPrice } from "@lib/economy/gifts.util";
import { findPet, petRefund } from "@lib/economy/pets.util";
import { findItem } from "@lib/economy/shop.util";
import { type Gift, type GiftBlock } from "@testify/shared";

/** Handing something over: by a member of staff, or by a giveaway to whoever won it. */

function newPet(petId: string): Pet {
	const kind = findPet(petId);
	if (kind === undefined) throw new Error(`There is no pet called ${petId}.`);
	return {
		petId: kind.id,
		name: kind.name,
		type: kind.name,
		emoji: kind.emoji,
		happiness: 100,
		hunger: 100,
		purchasedAt: new Date(),
		lastFed: new Date(),
		lastWalked: new Date(),
		gift: true,
	};
}

/** Puts it on the account in one update; false when the account cannot take it, or has had this prize before. */
async function put(guildId: string, userId: string, gift: Gift, receipt?: string): Promise<boolean> {
	switch (gift.kind) {
		case "title":
		case "colour":
			return giveCosmetic(guildId, userId, gift.id, receipt);
		case "pet":
			return givePet(guildId, userId, newPet(gift.id), receipt === undefined ? {} : { receipt });
		case "item": {
			const item = findItem(gift.id);
			if (item === undefined) throw new Error(`There is no item called ${gift.id}.`);
			const row = { itemId: item.id, name: item.name, emoji: item.emoji, quantity: gift.amount };
			return (await addInventoryItem(guildId, userId, row, item.maxHeld, 0, receipt)) !== null;
		}
		case "mesos":
			if (receipt !== undefined) return payPrize(guildId, userId, gift.amount, receipt);
			await adjustWallet(guildId, userId, gift.amount, "staff-added");
			return true;
	}
}

const REFUSALS: Record<GiftBlock, string> = {
	owned: "They already have that one.",
	hasPet:
		"They already have a pet, and can look after one at a time. `/give prize` in Discord lets them choose which to keep.",
	full: "They cannot hold that many of it.",
};

/**
 * What `/give prize` and a member's page on the dashboard do. `waiting` is only for a caller that can show the button to
 * choose with, since somebody who has a pet decides which to keep; without `canOffer` they are refused.
 */
export async function giveByHand(
	guildId: string,
	userId: string,
	gift: Gift,
	{ canOffer = false }: { canOffer?: boolean } = {},
): Promise<"given" | "waiting"> {
	if (giftName(gift) === null) throw new UserFacingError("That is not something I can give. Pick one from the list.");
	const account = await getOrCreateAccount(guildId, userId);
	const refuse = (blocked: GiftBlock | null): void => {
		if (blocked !== null) throw new UserFacingError(REFUSALS[blocked]);
	};
	const before = giftBlock(account, gift);
	if (before === "hasPet" && canOffer) return "waiting";
	refuse(before);
	if (await put(guildId, userId, gift)) return "given";
	const now = giftBlock(await lookAtAccount(guildId, userId), gift);
	if (now === "hasPet" && canOffer) return "waiting";
	refuse(now);
	throw new UserFacingError("Their account changed at the same moment. Try again.");
}

/**
 * `paid` is its price in mesos, for somebody who bought the same thing after entering. `waiting` is a pet for somebody
 * who has one, since only they can decide which to keep.
 */
export type Handed = "given" | "paid" | "waiting";

const hasHad = (account: EconomyAccount, giveawayId: string): boolean =>
	account.received?.includes(giveawayId) === true;

/** Hands a winner their prize, once however often it is tried. Throws when it could not be done yet. */
export async function handPrize(guildId: string, userId: string, giveawayId: string, gift: Gift): Promise<Handed> {
	const account = await getOrCreateAccount(guildId, userId);
	if (hasHad(account, giveawayId) || (await put(guildId, userId, gift, giveawayId))) return "given";

	const now = await lookAtAccount(guildId, userId);
	if (hasHad(now, giveawayId)) return "given";
	const blocked = giftBlock(now, gift);
	if (blocked === "hasPet") return "waiting";
	if (blocked !== null && (await payPrize(guildId, userId, giftPrice(gift), giveawayId))) return "paid";
	throw new Error("The account could not take the prize yet.");
}

/** Takes in a pet that was won, in place of `over`, the one it was agreed to give up; false when that has changed. */
export async function takeWonPet(
	guildId: string,
	userId: string,
	giveawayId: string,
	petId: string,
	over: Pet | null,
): Promise<boolean> {
	const done = await givePet(guildId, userId, newPet(petId), {
		receipt: giveawayId,
		...(over?.petId ? { over: { petId: over.petId, refund: petRefund(over) } } : {}),
	});
	return done || hasHad(await lookAtAccount(guildId, userId), giveawayId);
}
