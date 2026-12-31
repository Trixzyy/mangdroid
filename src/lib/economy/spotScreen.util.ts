import { ButtonStyle } from "discord.js";
import { customId } from "@core/button";
import { type EconomyAccount } from "@database/models/economy.schema";
import { button, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, sectionWithButton, text } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { foundIn } from "@lib/economy/collection.util";
import { GATHER_PANEL_ID } from "@lib/economy/economy.constants";
import {
	aboard,
	type DayPart,
	dayPart,
	type FishingSpot,
	SPOTS,
	spotOf,
	spotRows,
} from "@lib/economy/fishingSpots.util";
import { ACTIVITY_EMOJI, findCatch } from "@lib/economy/gathering.util";
import { discordTime, formatMesos } from "@lib/format/format.util";

const PART_TEXT: Record<DayPart, string> = {
	morning: "It is **morning** on the water",
	day: "It is the **middle of the day** on the water",
	evening: "It is **evening** on the water",
	night: "It is **night** on the water",
};

type Angler = Pick<EconomyAccount, "fishSpot" | "boatUntil" | "catchLog">;

/** What bites there now: the ones already caught by name, the rest only counted. */
function biting(spot: FishingSpot, account: Angler, now: number): string {
	const fish = spotRows(spot, "rod", now)
		.map((entry) => findCatch(entry.id)!)
		.filter((entry) => entry.rarity !== "junk");
	const known = fish.filter((entry) => foundIn(account.catchLog, entry.id) !== undefined).map((entry) => entry.name);
	const unknown = fish.length - known.length;
	if (unknown === 0) return `Biting: ${known.join(", ")}`;
	const fresh = `${String(unknown)} new to you`;
	return `Biting: ${known.length === 0 ? fresh : `${known.join(", ")} and ${fresh}`}`;
}

/** `/gather spots`: the four places to fish, what bites in each right now, and the boat. */
export function spotScreen(account: Angler, ownerId: string, now: number, note?: string): ContainerMessage {
	const here = spotOf(account, now);
	const { part, until } = dayPart(now);
	const parts: ContainerPart[] = [
		...(note === undefined ? [] : [text(note), divider()]),
		text(
			`## ${ACTIVITY_EMOJI.fish} Where to fish\n${PART_TEXT[part]}, until ${discordTime(until, "t")}. Some fish only bite at one time of day.\n-# Every spot pays about the same. The fish are different.`,
		),
		divider(),
	];

	for (const [index, spot] of SPOTS.entries()) {
		if (index > 0) parts.push(divider());
		const sailing = spot.ticket !== undefined && aboard(account, now) && account.boatUntil;
		const locked = spot.ticket !== undefined && !sailing;
		parts.push(
			sectionWithButton(
				[
					`**${spot.emoji} ${spot.name}**`,
					`-# ${spot.about}`,
					biting(spot, account, now),
					...(sailing ? [`-# Your boat ticket ends ${discordTime(sailing, "R")}`] : []),
					...(locked ? [`-# A boat ticket costs ${formatMesos(spot.ticket ?? 0)} and lasts a day`] : []),
				].join("\n"),
				locked
					? button({
							id: customId(GATHER_PANEL_ID, "boat", ownerId),
							label: "Buy a ticket",
							style: ButtonStyle.Success,
						})
					: button({
							id: customId(GATHER_PANEL_ID, "spot", spot.id, ownerId),
							label: spot === here ? "You are here" : "Fish here",
							disabled: spot === here,
						}),
			),
		);
	}

	parts.push(
		divider(),
		row(
			button({ id: customId(GATHER_PANEL_ID, "cast", ownerId), label: "Cast", style: ButtonStyle.Primary }),
			button({ id: customId(GATHER_PANEL_ID, "log", ownerId), label: "Collection", icon: "trophy" }),
		),
	);
	return containerMessage(container({ category: "economy", parts }));
}
