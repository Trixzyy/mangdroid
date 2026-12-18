import { ButtonStyle } from "discord.js";
import { theme } from "@config/theme";
import { customId } from "@core/button";
import { icon, iconData } from "@core/emoji";
import { button, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, sectionWithThumbnail, text } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { BALANCE_PANEL_ID } from "@lib/economy/economy.constants";
import { escapeMarkdown, formatMesos } from "@lib/format/format.util";

/** The wallet, and the things you would do next. */

interface BalanceView {
	wallet: number;
	bank: number;
	username: string;
	avatarUrl: string;
	/** False when looking someone else up, which hides the action buttons. */
	own: boolean;
	/** Shown as a banner after an action, rather than as a second message. */
	note?: string;
	/** Greys out Daily when it has already been claimed today. */
	dailyReady?: boolean;
}

export function balancePanel(view: BalanceView, ownerId: string): ContainerMessage {
	const total = view.wallet + view.bank;

	const body =
		`## ${icon("moneybag")} ${escapeMarkdown(view.username)}'s balance\n` +
		`${theme.emoji.wallet} **Wallet** ${formatMesos(view.wallet)}\n` +
		`${theme.emoji.bank} **Bank** ${formatMesos(view.bank)}\n` +
		`${theme.emoji.coin} **Total** ${formatMesos(total)}`;

	const parts: ContainerPart[] = [
		view.note !== undefined ? text(`${icon("check")} ${view.note}`) : undefined,
		view.note !== undefined ? divider() : undefined,
		sectionWithThumbnail(body, view.avatarUrl, `${view.username}'s avatar`),
	].filter((part) => part !== undefined);

	if (!view.own) return containerMessage(container({ category: "economy", parts }));

	return containerMessage(
		container({
			category: "economy",
			parts: [
				...parts,
				divider(),
				row(
					button({
						id: customId(BALANCE_PANEL_ID, "dep", ownerId),
						label: "Deposit",
						emoji: iconData("bank"),
						disabled: view.wallet <= 0,
					}),
					button({
						id: customId(BALANCE_PANEL_ID, "wit", ownerId),
						label: "Withdraw",
						emoji: iconData("wallet"),
						disabled: view.bank <= 0,
					}),
					button({
						id: customId(BALANCE_PANEL_ID, "daily", ownerId),
						label: "Daily",
						style: ButtonStyle.Success,
						disabled: view.dailyReady === false,
					}),
				),
				row(
					button({ id: customId(BALANCE_PANEL_ID, "shop", ownerId), label: "Shop", emoji: iconData("cart") }),
					button({ id: customId(BALANCE_PANEL_ID, "inv", ownerId), label: "Inventory", emoji: iconData("box") }),
					button({ id: customId(BALANCE_PANEL_ID, "refresh", ownerId), label: "Refresh", emoji: iconData("refresh") }),
				),
			],
		}),
	);
}
