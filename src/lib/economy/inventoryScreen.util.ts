import { ButtonStyle } from "discord.js";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { type EconomyAccount } from "@database/models/economy.schema";
import { button, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, sectionWithButton, text } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { INVENTORY_PANEL_ID } from "@lib/economy/economy.constants";
import { findTool, usesLeft } from "@lib/economy/gathering.util";
import { findLuckItem } from "@lib/economy/luck.util";
import { findItem } from "@lib/economy/shop.util";
import { startHint } from "@lib/economy/starting.util";
import { wearTitleRow } from "@lib/economy/wonTitle.util";
import { escapeMarkdown, formatNumber } from "@lib/format/format.util";

/** What you own, with the thing you would do to each item beside it. */

const INVENTORY_PAGE = 5;

interface InventoryEntry {
	itemId: string;
	name: string;
	emoji: string;
	quantity: number;
	uses?: number;
}

const TOOL_ACTION = { fish: "Cast", hunt: "Hunt" } as const;

/** Only items still held; a quantity of zero is a leftover row, not a possession. */
export function heldItems(account: EconomyAccount): InventoryEntry[] {
	return account.inventory
		.filter((item) => item.quantity > 0)
		.map((item) => ({
			itemId: item.itemId,
			name: item.name,
			emoji: item.emoji,
			quantity: item.quantity,
			...(item.uses === undefined ? {} : { uses: item.uses }),
		}));
}

export function inventoryScreen(
	account: EconomyAccount & { opened?: boolean },
	username: string,
	ownerId: string,
	page = 0,
	note?: string,
	/** False when looking at someone else, which drops every control. */
	own = true,
	/** A title the last use won, offered to wear. */
	won?: string,
): ContainerMessage {
	const items = heldItems(account);
	const pages = Math.max(1, Math.ceil(items.length / INVENTORY_PAGE));
	const current = Math.min(Math.max(0, page), pages - 1);
	const shown = items.slice(current * INVENTORY_PAGE, current * INVENTORY_PAGE + INVENTORY_PAGE);

	const parts: ContainerPart[] = [
		text(
			`## ${icon("box")} ${escapeMarkdown(username)}'s inventory\n` +
				(items.length === 0
					? "Nothing here yet. The shop sells tools, padlocks and more."
					: `${formatNumber(items.length)} kind${items.length === 1 ? "" : "s"} of item · Wallet **${formatNumber(account.wallet)}**`) +
				(own && account.opened === false ? `\n-# ${startHint()}` : ""),
		),
	];

	if (note !== undefined) parts.push(divider(), text(`${icon("check")} ${note}`));
	if (won !== undefined) parts.push(wearTitleRow(won, ownerId));
	if (shown.length > 0) parts.push(divider());

	for (const item of shown) {
		const definition = findItem(item.itemId);
		const tool = findTool(item.itemId);
		const left = usesLeft(item);
		const lucky = findLuckItem(item.itemId) !== undefined;
		const usable = tool !== undefined || lucky;

		parts.push(
			sectionWithButton(
				`**${item.emoji} ${item.name}** ×${formatNumber(item.quantity)}\n` +
					`${definition?.description ?? "​"}` +
					(left === undefined
						? usable
							? ""
							: "\n-# Cannot be used directly"
						: `\n-# ${formatNumber(left)} use${left === 1 ? "" : "s"} left on the one in hand`),
				button({
					id: customId(INVENTORY_PANEL_ID, "use", item.itemId, current, ownerId),
					label: tool ? TOOL_ACTION[tool.activity] : "Use",
					style: ButtonStyle.Success,
					disabled: !usable || !own,
				}),
			),
		);
	}

	parts.push(divider());

	if (pages > 1) {
		parts.push(
			text(`-# Page ${current + 1} of ${pages}`),
			row(
				button({
					id: customId(INVENTORY_PANEL_ID, "page", String(current - 1), ownerId),
					label: "Previous",
					disabled: current <= 0,
				}),
				button({
					id: customId(INVENTORY_PANEL_ID, "page", String(current + 1), ownerId),
					label: "Next",
					disabled: current >= pages - 1,
				}),
			),
		);
	}

	if (own) {
		parts.push(
			row(
				button({ id: customId(INVENTORY_PANEL_ID, "shop", ownerId), label: "Shop", icon: "cart" }),
				button({ id: customId(INVENTORY_PANEL_ID, "bal", ownerId), label: "Balance", icon: "moneybag" }),
			),
		);
	}

	return containerMessage(container({ category: "economy", parts }));
}
