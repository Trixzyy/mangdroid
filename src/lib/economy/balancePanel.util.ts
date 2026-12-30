import { ButtonStyle } from "discord.js";
import { customId } from "@core/button";
import { icon, inlineIcon } from "@core/emoji";
import { button, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, sectionWithThumbnail, text } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { BALANCE_PANEL_ID } from "@lib/economy/economy.constants";
import { smallLink } from "@lib/economy/guide.util";
import { openingTitlesLine, startHint } from "@lib/economy/starting.util";
import { wearTitlesRow } from "@lib/economy/wonTitle.util";
import { escapeMarkdown, mesosText } from "@lib/format/format.util";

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
	/** False for somebody with no account here yet, who is shown where to start. */
	opened?: boolean;
	/** In the week after a reset: the titles waiting for whoever opens an account, or just won and not worn yet. */
	openingTitles?: readonly string[];
	/** Greys out Daily when it has already been claimed today. */
	dailyReady?: boolean;
}

export function balancePanel(view: BalanceView, ownerId: string): ContainerMessage {
	const total = view.wallet + view.bank;

	const body =
		`## ${icon("moneybag")} ${escapeMarkdown(view.username)}'s balance\n` +
		`${inlineIcon("wallet")} **Wallet** ${mesosText(view.wallet)}\n` +
		`${inlineIcon("bank")} **Bank** ${mesosText(view.bank)}\n\n` +
		`${inlineIcon("mesos")} **Total ${mesosText(total)}**` +
		(view.own && view.opened === false ? `\n\n-# ${startHint(true, view.openingTitles)}` : "") +
		(view.own ? smallLink("bank") : "");

	const parts: ContainerPart[] = [
		view.note !== undefined ? text(`${icon("check")} ${view.note}`) : undefined,
		view.note !== undefined ? divider() : undefined,
		sectionWithThumbnail(body, view.avatarUrl, `${view.username}'s avatar`),
	].filter((part) => part !== undefined);

	const won = view.opened === false ? [] : (view.openingTitles ?? []);
	if (!view.own) return containerMessage(container({ category: "economy", parts }));

	return containerMessage(
		container({
			category: "economy",
			parts: [
				...parts,
				...(won.length === 0
					? []
					: [divider(), text(`${icon("crown")} ${openingTitlesLine(won)}`), wearTitlesRow(won, ownerId)]),
				divider(),
				row(
					button({
						id: customId(BALANCE_PANEL_ID, "dep", ownerId),
						label: "Deposit",
						icon: "bank",
						disabled: view.wallet <= 0,
					}),
					button({
						id: customId(BALANCE_PANEL_ID, "wit", ownerId),
						label: "Withdraw",
						icon: "wallet",
						disabled: view.bank <= 0,
					}),
					button({
						id: customId(BALANCE_PANEL_ID, "daily", ownerId),
						label: "Daily",
						style: ButtonStyle.Success,
						icon: "gift",
						disabled: view.dailyReady === false,
					}),
				),
				row(
					button({ id: customId(BALANCE_PANEL_ID, "shop", ownerId), label: "Shop", icon: "cart" }),
					button({ id: customId(BALANCE_PANEL_ID, "inv", ownerId), label: "Inventory", icon: "box" }),
					button({ id: customId(BALANCE_PANEL_ID, "refresh", ownerId), label: "Refresh", icon: "refresh" }),
				),
			],
		}),
	);
}
