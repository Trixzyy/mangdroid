import { type EmbedBuilder } from "discord.js";
import { PETS } from "@config/constants";
import { icon } from "@core/emoji";
import { type Pet } from "@database/models/economy.schema";
import { embed } from "@lib/discord/embeds.util";
import { careFactor, careOf, PERK_TEXT, percentText, petEffects } from "@lib/economy/petEffects.util";
import { findPet, petLook, petMeters, petStatus } from "@lib/economy/pets.util";
import { discordTime, formatMesos, formatNumber, progressBar } from "@lib/format/format.util";

/** `/pet view`: how the pet is, and exactly what it is doing for its owner right now. */

function careLine(care: number): string {
	const share = Math.round(careFactor(care) * 100);
	if (care >= PETS.careFull) return "Well looked after, so it gives its whole effect.";
	if (care <= PETS.careNone) return "Neglected, so it does nothing until it is fed and walked.";
	return `It gives **${String(share)}%** of its effect. Keep both bars at ${String(PETS.careFull)}% or more for all of it.`;
}

export function petCard(pet: Pet, now: number, petStrength: number): EmbedBuilder {
	const look = petLook(pet);
	const species = pet.petId === null ? undefined : findPet(pet.petId);
	const { happiness, hunger } = petMeters(pet, now);
	const status = petStatus(happiness, hunger);
	const effects = petEffects(pet, now, petStrength);

	const fields = [
		{ name: "Species", value: species ? `${species.emoji} ${species.name}` : (pet.type ?? "Unknown"), inline: true },
		{ name: "Rarity", value: species?.rarity ?? "Unknown", inline: true },
		{ name: "Feeding", value: species ? formatNumber(species.feedCost) : "Unknown", inline: true },
		{ name: "Happiness", value: `${progressBar(happiness, 100, 12)} ${String(happiness)}%` },
		{ name: "Fullness", value: `${progressBar(hunger, 100, 12)} ${String(hunger)}%` },
	];

	if (effects !== null) {
		const doing = [
			`${icon("moneybag")} **+${percentText(effects.boost)}** on work, catches and scouting (up to ${percentText(effects.species.boost)})`,
			`${icon("moneybag")} **+${percentText(effects.heistBonus * 100)}** to a heist's odds`,
		];
		for (const perk of effects.perks) {
			const amount = {
				finder: effects.finderChance,
				guard: effects.guardShare,
				swift: effects.swiftShare,
				lucky: effects.luckyShare,
			}[perk];
			doing.push(`${icon("star")} **${PERK_TEXT[perk].name}** (${percentText(amount * 100)}): ${PERK_TEXT[perk].does}`);
		}
		if (effects.species.allowance > 0) {
			doing.push(`${formatMesos(effects.allowance, { bold: true, icon: true })} an hour allowance, into the bank`);
		}
		fields.push({ name: "What it does for you now", value: doing.join("\n") });
		fields.push({ name: "Care", value: careLine(careOf(pet, now)) });
	}

	fields.push({
		name: "Adopted",
		value: pet.purchasedAt ? discordTime(pet.purchasedAt, "R") : "Unknown",
		inline: true,
	});

	return embed({
		category: "economy",
		title: `${look.emoji} ${look.name}`,
		description: `${status.emoji} **${status.mood}**${species ? `\n-# ${species.description}` : ""}`,
		fields,
	});
}
