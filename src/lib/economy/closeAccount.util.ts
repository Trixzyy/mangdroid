import { ButtonStyle } from "discord.js";
import { DAY_MS, type EconomyCooldownKey } from "@config/constants";
import { theme } from "@config/theme";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { type EconomyAccount } from "@database/models/economy.schema";
import { COOLDOWN_FIELDS } from "@database/repositories/economyRepository";
import { button, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, text } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { CLOSE_ACCOUNT_ID } from "@lib/economy/economy.constants";
import { cooldownOf } from "@lib/economy/rewards.util";
import { formatMesos } from "@lib/format/format.util";
import { type ServerTuning } from "@testify/shared";

/** A missing or unreadable date counts as long past, as an account from before the field was kept is. */
function after(date: Date | null | undefined, waitMs: number): number {
	const time = date === null || date === undefined ? Number.NaN : new Date(date).getTime();
	return Number.isFinite(time) ? time + waitMs : 0;
}

/** When an account may be closed: a day after it opened and once every cooldown has run, since closing forgets them. */
export function closableAt(
	account: Pick<EconomyAccount, "createdAt" | (typeof COOLDOWN_FIELDS)[EconomyCooldownKey]>,
	tuning: Pick<ServerTuning, "paceRate">,
): number {
	const keys = Object.keys(COOLDOWN_FIELDS) as EconomyCooldownKey[];
	return Math.max(
		after(account.createdAt, DAY_MS),
		...keys.map((key) => after(account[COOLDOWN_FIELDS[key]], cooldownOf(key, tuning))),
	);
}

/** What closing takes away and what opening again will not bring back, then Cancel and Close account. */
export function closeAccountPanel(account: Pick<EconomyAccount, "wallet" | "bank">, userId: string): ContainerMessage {
	return containerMessage(
		container({
			accent: theme.colours.error,
			parts: [
				text(
					`## ${icon("trash")} Close your account?\nYou have ${formatMesos(account.wallet + account.bank, { bold: true })} in this server. **Closing cannot be undone.**`,
				),
				divider(),
				text(
					[
						"### What goes",
						"Your wallet, bank, items, house, businesses, pet, job level, daily streak, prestige, collection, titles and styles.",
						"### If you open one again",
						"It starts with nothing in it. The starting money, and any achievement, quest or weekly goal you were already paid for, are only paid once.",
					].join("\n"),
				),
				divider(),
				row(
					button({ id: customId(CLOSE_ACCOUNT_ID, "cancel", userId), label: "Cancel" }),
					button({ id: customId(CLOSE_ACCOUNT_ID, "yes", userId), label: "Close account", style: ButtonStyle.Danger }),
				),
			],
		}),
	);
}

/** Takes the panel's place once it is answered, so its buttons go. */
export function closeAccountAnswer(closed: boolean): ContainerMessage {
	return containerMessage(
		container({
			accent: closed ? theme.colours.success : theme.colours.info,
			parts: [
				text(
					closed
						? `## ${theme.emoji.success} Your account is closed\n\`/daily\` or \`/work\` opens a new one, if you ever want to start again from nothing.`
						: `## ${icon("info")} Your account is still open\nNothing was changed.`,
				),
			],
		}),
	);
}
