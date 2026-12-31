import { ButtonStyle } from "discord.js";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { type BagStack } from "@database/models/economy.schema";
import { button, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, sectionWithButton, text } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { GATHER_PANEL_ID } from "@lib/economy/economy.constants";
import { BAIT_EMOJI, bagValue, findCatch, heldStacks, type ScoutPlace, stackValue } from "@lib/economy/gathering.util";
import { smallLink } from "@lib/economy/guide.util";
import { formatMesos, formatNumber } from "@lib/format/format.util";

/** The bag of catches with a Sell button beside each, and the three places a scouting trip can go. */

const BAG_PAGE = 5;

const RISK_LABEL = {
	safe: "steady pickings",
	steady: "could go either way",
	wild: "big finds or nothing",
	secret: "this was not on the map yesterday",
} as const;

export function bagScreen(
	bag: readonly BagStack[] | undefined,
	gatherRate: number,
	ownerId: string,
	page = 0,
	note?: string,
	bait = 0,
): ContainerMessage {
	const stacks = heldStacks(bag);
	const pages = Math.max(1, Math.ceil(stacks.length / BAG_PAGE));
	const current = Math.min(Math.max(0, page), pages - 1);
	const shown = stacks.slice(current * BAG_PAGE, current * BAG_PAGE + BAG_PAGE);

	const parts: ContainerPart[] = [
		text(
			`## ${icon("box")} Your bag\n` +
				(stacks.length === 0
					? "Empty. `/gather fish` and `/gather hunt` fill it."
					: `Worth ${formatMesos(bagValue(stacks, gatherRate), { bold: true })} in all.`) +
				(bait > 0 ? `\n${BAIT_EMOJI} ${formatNumber(bait)} bait` : "") +
				smallLink("gathering"),
		),
		divider(),
	];

	if (note !== undefined) parts.push(text(note), divider());

	for (const stack of shown) {
		const found = findCatch(stack.itemId);
		if (!found) continue;
		parts.push(
			sectionWithButton(
				`**${found.emoji} ${found.name}** ×${formatNumber(stack.quantity)}\n-# ${found.rarity} · ${formatNumber(
					stackValue(stack, gatherRate),
				)} for the stack`,
				button({
					id: customId(GATHER_PANEL_ID, "sell", stack.itemId, String(current), ownerId),
					label: "Sell",
					style: ButtonStyle.Danger,
				}),
			),
		);
	}

	if (pages > 1) {
		parts.push(
			divider(),
			text(`-# Page ${String(current + 1)} of ${String(pages)}`),
			row(
				button({
					id: customId(GATHER_PANEL_ID, "page", String(current - 1), ownerId),
					label: "Previous",
					disabled: current <= 0,
				}),
				button({
					id: customId(GATHER_PANEL_ID, "page", String(current + 1), ownerId),
					label: "Next",
					disabled: current >= pages - 1,
				}),
			),
		);
	}

	parts.push(
		divider(),
		row(
			button({
				id: customId(GATHER_PANEL_ID, "sellall", ownerId),
				label: "Sell all",
				icon: "moneybag",
				style: ButtonStyle.Danger,
				disabled: stacks.length === 0,
			}),
			button({ id: customId(GATHER_PANEL_ID, "log", ownerId), label: "Collection", icon: "trophy" }),
		),
	);

	return containerMessage(container({ category: "economy", parts }));
}

/** The places a trip can go, each a button that goes there; the offer's time makes the trip pay once. */
export function scoutScreen(places: readonly ScoutPlace[], offeredAt: Date, ownerId: string): ContainerMessage {
	const parts: ContainerPart[] = [text(`## ${icon("search")} Where do you want to look?`), divider()];
	for (const place of places) {
		parts.push(
			sectionWithButton(
				`**${place.emoji} ${place.name[0]?.toUpperCase() ?? ""}${place.name.slice(1)}**\n-# ${RISK_LABEL[place.risk]}`,
				button({
					id: customId(GATHER_PANEL_ID, "go", place.id, String(offeredAt.getTime()), ownerId),
					label: "Go",
				}),
			),
		);
	}
	return containerMessage(container({ category: "economy", parts }));
}

/** A scouting result in place of the choice, so nothing is left to press; the plantation puts its own name on it. */
export function scoutDoneScreen(message: string, place?: ScoutPlace, controls?: ContainerPart): ContainerMessage {
	const title = place?.risk === "secret" ? `${place.emoji} ${place.name}` : `${icon("search")} Scouting`;
	const parts = [text(`## ${title}`), divider(), text(message), ...(controls === undefined ? [] : [controls])];
	return containerMessage(container({ category: "economy", parts }));
}
