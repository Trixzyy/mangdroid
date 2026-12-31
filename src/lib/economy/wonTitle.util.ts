import { type ActionRowBuilder, ButtonStyle, type MessageActionRowComponentBuilder } from "discord.js";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { button, row } from "@lib/discord/components.util";
import { findCosmetic } from "@lib/economy/cosmetics.util";
import { SHOP_ID } from "@lib/economy/economy.constants";
import { type Gift } from "@testify/shared";

/** What somebody is told when they win a title, and the button that puts it on from where they won it. */

export function wonTitleText(titleId: string): string {
	return `${icon("crown")} The title **${findCosmetic(titleId, "title")?.name ?? ""}** is yours.`;
}

/** Answered privately by the shop's handler, so the message it sits on stays as it is. */
export function wearTitleRow(titleId: string, ownerId: string): ActionRowBuilder<MessageActionRowComponentBuilder> {
	return wearTitlesRow([titleId], ownerId);
}

export function wearTitlesRow(
	titleIds: readonly string[],
	ownerId: string,
): ActionRowBuilder<MessageActionRowComponentBuilder> {
	return row(
		...titleIds.map((titleId) =>
			button({
				id: customId(SHOP_ID, "put-on", titleId, ownerId),
				label: `Wear ${findCosmetic(titleId)?.name ?? "it"}`,
				style: ButtonStyle.Primary,
			}),
		),
	);
}

/** The button for a title or colour somebody was given, which only they can press; nothing for the rest. */
export function wearGiftRow(gift: Gift, ownerId: string): ActionRowBuilder<MessageActionRowComponentBuilder>[] {
	return gift.kind === "title" || gift.kind === "colour" ? [wearTitleRow(gift.id, ownerId)] : [];
}
