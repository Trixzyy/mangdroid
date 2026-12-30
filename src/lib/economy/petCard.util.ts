import { ButtonStyle } from "discord.js";
import { PETS } from "@config/constants";
import { customId } from "@core/button";
import { icon, inlineIcon } from "@core/emoji";
import { type Pet } from "@database/models/economy.schema";
import { card, factsInline, groupsOf, linesOf } from "@lib/discord/card.util";
import { button, row } from "@lib/discord/components.util";
import { withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { PET_PANEL_ID } from "@lib/economy/economy.constants";
import { guideLink } from "@lib/economy/guide.util";
import { careFactor, careOf, percentText, petEffects } from "@lib/economy/petEffects.util";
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

/** Each perk as a sentence about what its owner gets, rather than a name and a number to look up. */
function perkLines({ perks, ...amounts }: NonNullable<ReturnType<typeof petEffects>>): string[] {
	const share = (value: number): string => `**${percentText(value * 100)}**`;
	const lines = {
		finder: `${inlineIcon("search")} ${share(amounts.finderChance)} chance of an extra catch`,
		guard: `${inlineIcon("shield")} ${share(amounts.guardShare)} of every robbery stopped`,
		swift: `${inlineIcon("clock")} ${share(amounts.swiftShare)} shorter waits to fish, hunt and scout`,
		generous: `${inlineIcon("gift")} ${share(amounts.generousShare)} more from your daily`,
	};
	return perks.map((perk) => lines[perk]);
}

/** `note` is what a press just did, shown on the card it redraws. */
export function petCard(
	pet: Pet,
	now: number,
	petStrength: number,
	ownerId: string,
	note?: string,
	food?: number,
): ContainerMessage {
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
			headline: [`${status.emoji} **${status.mood}**`],
			sections: [
				{
					lines: [
						groupsOf(
							linesOf(
								`${progressBar(happiness, 100, BAR)} **${String(happiness)}%** happy`,
								`${progressBar(hunger, 100, BAR)} **${String(hunger)}%** full`,
							),
							effects !== null && careLine(careOf(pet, now)),
						),
					],
				},
				{
					icon: "star",
					title: "What you get",
					lines:
						effects === null
							? []
							: [
									`${inlineIcon("briefcase")} **+${percentText(effects.boost)}** pay from work, catches and scouting`,
									`${inlineIcon("moneybag")} **+${percentText(effects.heistBonus * 100)}** to a heist's odds`,
									effects.species.allowance > 0 &&
										`${inlineIcon("bank")} ${formatMesos(effects.allowance, { bold: true })} an hour into your bank`,
									...perkLines(effects),
								],
				},
			],
			hint: factsInline(
				species !== undefined && `${species.rarity} ${species.name.toLowerCase()}`,
				pet.purchasedAt && `adopted ${discordTime(pet.purchasedAt, "R")}`,
				guideLink("pets"),
			),
			controls: [
				row(
					button({
						id: customId(PET_PANEL_ID, "feed", ownerId),
						label:
							species === undefined
								? "Feed"
								: food === 0
									? "Feed for free"
									: `Feed for ${formatNumber(food ?? species.feedCost)}`,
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
