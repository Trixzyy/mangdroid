import { ButtonStyle } from "discord.js";
import { DAY_MS, PET_TRIPS, PETS } from "@config/constants";
import { customId } from "@core/button";
import { icon, inlineIcon } from "@core/emoji";
import { type Pet } from "@database/models/economy.schema";
import { card, factsInline, groupsOf, linesOf } from "@lib/discord/card.util";
import { button, row } from "@lib/discord/components.util";
import {
	container,
	containerMessage,
	divider,
	sectionWithButton,
	text,
	withoutPings,
} from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { PET_PANEL_ID } from "@lib/economy/economy.constants";
import { guideLink } from "@lib/economy/guide.util";
import { careFactor, careOf, percentText, petEffects } from "@lib/economy/petEffects.util";
import { findPet, petLook, petMeters, petStatus } from "@lib/economy/pets.util";
import {
	haulSize,
	haulText,
	openPlaces,
	placeOf,
	type TripPlace,
	tripState,
	type TripState,
} from "@lib/economy/petTrips.util";
import { nextQuestDay } from "@lib/economy/quests.util";
import {
	discordTime,
	escapeMarkdown,
	formatDurationLong,
	formatMesos,
	formatNumber,
	progressBar,
} from "@lib/format/format.util";

/** `/pet view`: how the pet is, and exactly what it is doing for its owner right now. */

const BAR = 12;

function careLine(care: number): string {
	const share = Math.round(careFactor(care) * 100);
	if (care >= PETS.careFull) return "Well looked after, so it gives its whole effect.";
	if (care <= PETS.careNone) return "Neglected, so it does nothing until it is fed and walked.";
	return `It gives **${String(share)}%** of its effect. Keep both bars at ${String(PETS.careFull)}% or more for all of it.`;
}

function tripLine(state: TripState, now: number): string {
	switch (state.kind) {
		case "away": {
			const { name, unit } = placeOf(state.trip);
			return `At **${name}** for ${unit[1]}, back ${discordTime(state.backAt, "R")}.`;
		}
		case "back": {
			const { name, unit } = placeOf(state.trip);
			return `Back from **${name}** with ${unit[1]} for you.`;
		}
		case "resting":
			return `Done for today. It can go again ${discordTime(state.nextAt, "R")}.`;
		case "home":
			return `Ready to go. Today you can send it for ${listOf(openPlaces(now))}.`;
	}
}

function listOf(places: readonly TripPlace[]): string {
	const brings = places.map((place) => `**${place.unit[1]}**`);
	return `${brings.slice(0, -1).join(", ")} or ${brings.at(-1) ?? ""}`;
}

const TRIP_BUTTON: Record<TripState["kind"], string> = {
	home: "Send on a trip",
	away: "Out on a trip",
	back: "See what it brought",
	resting: "Trip done today",
};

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
	{ note, food }: { note?: string | undefined; food?: number } = {},
): ContainerMessage {
	const look = petLook(pet);
	const species = pet.petId === null ? undefined : findPet(pet.petId);
	const { happiness, hunger } = petMeters(pet, now);
	const status = petStatus(happiness, hunger);
	const effects = petEffects(pet, now, petStrength);
	const trip = tripState(pet, now);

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
				{
					icon: "box",
					title: "Trips",
					lines: [tripLine(trip, now)],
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
						disabled: trip.kind === "away",
					}),
					button({
						id: customId(PET_PANEL_ID, "trip", ownerId),
						label: TRIP_BUTTON[trip.kind],
						style: trip.kind === "back" ? ButtonStyle.Success : ButtonStyle.Secondary,
						disabled: trip.kind === "away" || trip.kind === "resting",
					}),
				),
			],
		}),
	);
}

/** The three places open today, what this pet would bring from each, and what tomorrow has. */
export function tripScreen(pet: Pet, now: number, petStrength: number, ownerId: string): ContainerMessage {
	const look = petLook(pet);
	const effects = petEffects(pet, now, petStrength);
	const strength = effects?.strength ?? 0;
	const rarity = effects?.species.rarity ?? "Common";
	const parts: ContainerPart[] = [
		text(
			linesOf(
				`## ${look.emoji} Send ${escapeMarkdown(look.name)} on a trip`,
				strength === 0
					? "It is too neglected to go. Feed it and take it for a walk first."
					: `Choose what it brings you. It is away for **${formatDurationLong(PET_TRIPS.awayMs)}**, once a day.`,
				`-# New places ${discordTime(new Date(nextQuestDay(now)), "R")}`,
			),
		),
		divider(),
	];

	for (const place of openPlaces(now)) {
		parts.push(
			sectionWithButton(
				linesOf(
					`**${place.emoji} ${place.name.replace("the", "The")}**`,
					strength === 0 ? `For ${place.unit[1]}` : `Brings ${haulText(place, haulSize(place, rarity, strength))}`,
				),
				button({
					id: customId(PET_PANEL_ID, "go", place.id, ownerId),
					label: "Send here",
					style: ButtonStyle.Success,
					disabled: strength === 0,
				}),
			),
		);
	}

	parts.push(
		divider(),
		text(
			linesOf(
				`Tomorrow: ${listOf(openPlaces(now + DAY_MS))}`,
				strength > 0 &&
					careOf(pet, now) < PETS.careFull &&
					`-# It would bring more with both bars at ${String(PETS.careFull)}%.`,
				"-# A rarer pet brings more.",
			),
		),
		row(button({ id: customId(PET_PANEL_ID, "view", ownerId), label: "Back", icon: "previous" })),
	);
	return withoutPings(containerMessage(container({ category: "economy", parts })));
}
