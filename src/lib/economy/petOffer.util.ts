import { randomUUID } from "node:crypto";
import { type ActionRowBuilder, ButtonStyle, type MessageActionRowComponentBuilder } from "discord.js";
import { type Category } from "@config/categories";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { type Pet } from "@database/models/economy.schema";
import { getOrCreateAccount } from "@database/repositories/economyRepository";
import { card, iconFact } from "@lib/discord/card.util";
import { button, row } from "@lib/discord/components.util";
import { withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { PET_PANEL_ID } from "@lib/economy/economy.constants";
import { takeWonPet } from "@lib/economy/giftActions.util";
import { findPet, petLook, petRefund } from "@lib/economy/pets.util";
import { escapeMarkdown, formatMesos } from "@lib/format/format.util";

/** A pet for somebody who already has one: they see both and choose, and nothing is swapped until they do. */

type QuietMessage = ContainerMessage & { allowedMentions: { parse: [] } };

interface PetSwap {
	category: Category;
	title: string;
	/** The id of the one on offer. */
	pet: string;
	/** The one they have now, and what rehoming it pays; null once they have none. */
	current: Pet | null;
	refund: number;
	/** The button that swaps, which must carry the pet it would replace. */
	takeId: string;
}

export function petSwapCard({ category, title, pet, current, refund, takeId }: PetSwap): QuietMessage {
	const kind = findPet(pet);
	const name = `${kind?.emoji ?? ""} **${kind?.name ?? "your pet"}**`;
	const mine = current === null ? "" : `${petLook(current).emoji} **${escapeMarkdown(petLook(current).name)}**`;
	const onTrip = current?.trip?.welcomed === false;
	return withoutPings(
		card({
			category,
			icon: "gift",
			title,
			headline: [
				current === null
					? `${name} is ready to come home with you.`
					: `You can look after one pet at a time. Swap ${mine} for ${name}?`,
			],
			sections: [
				{
					lines: [
						iconFact("chart", "Raises your pay by", kind === undefined ? null : `${String(kind.boost)}%`),
						onTrip && `${icon("clock")} It is on a trip, and what it brings is lost if you swap now.`,
						current !== null &&
							iconFact(
								"home",
								"Rehoming yours",
								refund === 0
									? "pays nothing, since it was a gift"
									: `pays ${formatMesos(refund, { bold: true })}, half of what it costs`,
							),
					],
				},
			],
			hint: current !== null && "A pet that was rehomed cannot come back. Not sure? The new one waits for you.",
			controls: [
				row(
					button({
						id: takeId,
						label: current === null ? "Bring it home" : "Swap them",
						style: current === null ? ButtonStyle.Success : ButtonStyle.Danger,
					}),
				),
			],
		}),
	);
}

export function petHomeCard(won: string, category: Category = "economy"): QuietMessage {
	const kind = findPet(won);
	return withoutPings(
		card({
			category,
			icon: "check",
			title: `${kind?.name ?? "Your pet"} is home`,
			headline: ["`/pet view` shows what it does for you, and `/pet feed` and `/pet walk` keep it happy."],
		}),
	);
}

/** On the message that offers it. The receipt is what makes the offer good for one pet, however often it is pressed. */
export function petOfferRow(
	petId: string,
	ownerId: string,
	receipt: string = randomUUID(),
): ActionRowBuilder<MessageActionRowComponentBuilder> {
	return row(
		button({
			id: customId(PET_PANEL_ID, "offer", petId, receipt, ownerId),
			label: "Collect",
			style: ButtonStyle.Success,
			icon: "gift",
		}),
	);
}

const TAKEN = "You have already collected this pet.";

export async function readPetOffer(
	guildId: string,
	userId: string,
	petId: string,
	receipt: string,
): Promise<QuietMessage> {
	const { pet, received } = await getOrCreateAccount(guildId, userId);
	if (received?.includes(receipt) === true) throw new UserFacingError(TAKEN);
	return petSwapCard({
		category: "economy",
		title: "A pet for you",
		pet: petId,
		current: pet,
		refund: pet === null ? 0 : petRefund(pet),
		takeId: customId(PET_PANEL_ID, "swap", petId, receipt, pet?.petId ?? "", userId),
	});
}

/** `over` is the pet the button said it would replace, so another one is never given up. */
export async function takePetOffer(
	guildId: string,
	userId: string,
	petId: string,
	receipt: string,
	over: string,
): Promise<QuietMessage> {
	const { pet, received } = await getOrCreateAccount(guildId, userId);
	if (received?.includes(receipt) === true) throw new UserFacingError(TAKEN);
	if ((pet?.petId ?? "") !== over || !(await takeWonPet(guildId, userId, receipt, petId, pet))) {
		throw new UserFacingError("Your pet has changed since. Press Collect again.");
	}
	return petHomeCard(petId);
}
