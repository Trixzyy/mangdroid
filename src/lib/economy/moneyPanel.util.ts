import { ButtonStyle } from "discord.js";
import { type IconName } from "@config/icons";
import { customId } from "@core/button";
import { icon, inlineIcon } from "@core/emoji";
import { button, quickAmountRow, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, text } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { BALANCE_PANEL_ID, MONEY_PANEL_ID } from "@lib/economy/economy.constants";
import { type MoneyAction, type MoneyOrigin } from "@lib/economy/economy.types";
import { startHint } from "@lib/economy/starting.util";
import { formatMesos, formatNumber, mesosText } from "@lib/format/format.util";

/** Choosing how much to move between wallet and bank, as a V2 panel so it can replace the balance panel in place. */

const LABELS: Record<MoneyAction, { title: string; done: string; source: string; icon: IconName }> = {
	dep: { title: "Deposit", done: "Deposited", source: "wallet", icon: "bank" },
	wit: { title: "Withdraw", done: "Withdrew", source: "bank", icon: "wallet" },
};

const FROM_BALANCE = "bal";

interface MoneyStep {
	action: MoneyAction;
	origin: MoneyOrigin;
	/** An amount button, the button that opens the form, or the form being sent. */
	step: "amount" | "custom" | "save";
}

/** The action a chooser's buttons carry, so the answer knows where it was opened from. */
export function moneyAction(action: MoneyAction, origin: MoneyOrigin): string {
	return origin === "balance" ? `${action}-${FROM_BALANCE}` : action;
}

export function parseMoneyAction(raw: string): MoneyStep | null {
	const parts = raw.split("-");
	const [action] = parts;
	if (action !== "dep" && action !== "wit") return null;

	const last = parts.at(-1);
	return {
		action,
		origin: parts.includes(FROM_BALANCE) ? "balance" : "command",
		step: last === "custom" || last === "save" ? last : "amount",
	};
}

export function moneyTitle(action: MoneyAction): string {
	return LABELS[action].title;
}

function balancesLine(balances: { wallet: number; bank: number }): string {
	return (
		`${inlineIcon("wallet")} **Wallet** ${mesosText(balances.wallet)}  ·  ` +
		`${inlineIcon("bank")} **Bank** ${mesosText(balances.bank)}`
	);
}

/** The chooser shown when no amount was given. */
export function amountPanel(
	action: MoneyAction,
	balances: { wallet: number; bank: number; opened?: boolean },
	ownerId: string,
	origin: MoneyOrigin = "command",
): ContainerMessage {
	const label = LABELS[action];
	const available = action === "dep" ? balances.wallet : balances.bank;

	const parts: ContainerPart[] = [
		text(
			`## ${icon(label.icon)} ${label.title}\n` +
				(available > 0
					? `How much would you like to move from your ${label.source}?`
					: `You have nothing in your ${label.source} to move.`) +
				(balances.opened === false ? `\n-# ${startHint()}` : ""),
		),
		text(balancesLine(balances)),
		divider(),
		quickAmountRow(MONEY_PANEL_ID, moneyAction(action, origin), available, ownerId, formatNumber),
	];

	if (origin === "balance") {
		parts.push(
			row(
				button({
					id: customId(BALANCE_PANEL_ID, "refresh", ownerId),
					label: "Back",
					icon: "previous",
					style: ButtonStyle.Secondary,
				}),
			),
		);
	}

	return containerMessage(container({ category: "economy", parts }));
}

/** What a move from `/deposit` or `/withdraw` ends on; one from the balance panel goes back to it instead. */
export function movedPanel(
	action: MoneyAction,
	amount: number,
	balances: { wallet: number; bank: number },
	note = "",
): ContainerMessage {
	return containerMessage(
		container({
			category: "economy",
			parts: [
				text(`## ${icon("check")} ${LABELS[action].done} ${mesosText(amount)}`),
				text(balancesLine(balances)),
				...(note === "" ? [] : [text(note)]),
			],
		}),
	);
}

export function movedNote(action: MoneyAction, amount: number): string {
	return `${LABELS[action].done} ${formatMesos(amount, { bold: true })}.`;
}
