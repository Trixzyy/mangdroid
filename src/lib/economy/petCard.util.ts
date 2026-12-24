import { ButtonStyle } from "discord.js";
import { PETS } from "@config/constants";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { type Pet } from "@database/models/economy.schema";
import { card } from "@lib/discord/card.util";
import { button, row } from "@lib/discord/components.util";
import { withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { PET_PANEL_ID } from "@lib/economy/economy.constants";
import { careFactor, careOf, PERK_TEXT, percentText, petEffects } from "@lib/economy/petEffects.util";
import { findPet, petLook, petMeters, petStatus } from "@lib/economy/pets.util";
import { discordTime, escapeMarkdown, formatMesos, formatNumber, progressBar } from "@lib/format/format.util";

/** `/pet view`: how the pet is, and exactly what it is doing for its owner right now. */

const BAR = 12;

function careLine(care: number): string {
	const share = Math.round(careFactor(care) * 100);
	if (care >= PETS.careFull) return "Well looked after, so it gives its whole effect.";
	if (care <= PETS.careNone) return "Neglected, so it does nothing until it is fed and walked.";
	return `It gives **${String(share)}%** of its effect. Keep both bars at ${String(PETS.careFull)}% or more for all of it.`;
}

function perkLines(effects: NonNullable<ReturnType<typeof petEffects>>): string[] {
	const amounts = {
		finder: effects.finderChance,
		guard: effects.guardShare,
		swift: effects.swiftShare,
		lucky: effects.luckyShare,
	};
	return effects.perks.map(
		(perk) => `**${PERK_TEXT[perk].name} ${percentText(amounts[perk] * 100)}** ${PERK_TEXT[perk].does}`,
	);
}

/** `note` is what a press just did, shown on the card it redraws. */
export function petCard(pet: Pet, now: number, petStrength: number, ownerId: string, note?: string): ContainerMessage {
	const look = petLook(pet);
	const species = pet.petId === null ? undefined : findPet(pet.petId);
	const { happiness, hunger } = petMeters(pet, now);
	const status = petStatus(happiness, hunger);
	const effects = petEffects(pet, now, petStrength);

	return withoutPings(
		card({
			category: "economy",
			emoji: look.emoji,
			title: escapeMarkdown(look.name),
			note: note === undefined ? undefined : `${icon("check")} ${note}`,
			headline: [
				`${status.emoji} **${status.mood}**` +
					(species === undefined ? "" : `, and a ${species.rarity.toLowerCase()} ${species.name.toLowerCase()}`),
				species !== undefined && `-# ${species.description}`,
			],
			sections: [
				{
					lines: [
						`${progressBar(happiness, 100, BAR)} **${String(happiness)}%** happy`,
						`${progressBar(hunger, 100, BAR)} **${String(hunger)}%** full`,
						effects !== null && careLine(careOf(pet, now)),
					],
				},
				{
					icon: "star",
					title: "What it does for you",
					lines:
						effects === null
							? []
							: [
									`**+${percentText(effects.boost)}** on work, catches and scouting (up to ${percentText(effects.species.boost)})`,
									`**+${percentText(effects.heistBonus * 100)}** to a heist's odds`,
									effects.species.allowance > 0 &&
										`${formatMesos(effects.allowance, { bold: true })} an hour allowance, into the bank`,
									...perkLines(effects),
								],
				},
			],
			hint: pet.purchasedAt && `Adopted ${discordTime(pet.purchasedAt, "R")}`,
			controls: [
				row(
					button({
						id: customId(PET_PANEL_ID, "feed", ownerId),
						label: species === undefined ? "Feed" : `Feed for ${formatNumber(species.feedCost)}`,
						style: hunger < PETS.careFull ? ButtonStyle.Success : ButtonStyle.Secondary,
					}),
					button({
						id: customId(PET_PANEL_ID, "walk", ownerId),
						label: "Walk",
						style: happiness < PETS.careFull ? ButtonStyle.Success : ButtonStyle.Secondary,
					}),
				),
			],
		}),
	);
}
