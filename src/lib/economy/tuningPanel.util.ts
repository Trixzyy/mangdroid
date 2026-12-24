import { ButtonStyle } from "discord.js";
import { customId } from "@core/button";
import { factsInline } from "@lib/discord/card.util";
import { option, row, select } from "@lib/discord/components.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { TUNING_PANEL_ID } from "@lib/economy/economy.constants";
import { guideLink } from "@lib/economy/guide.util";
import { formatDurationLong, formatMesos } from "@lib/format/format.util";
import { settingsScreen } from "@lib/settings/settingsScreen.util";
import { type ServerTuning, TUNING_RATES, XP_COOLDOWN_SECONDS } from "@testify/shared";

interface RatePicker {
	label: string;
	hint: string;
	action: string;
	current: number;
	/** What the rate is a share of, after "N% of the usual". */
	of: string;
}

// Discord caps a V2 message at 40 components, so each select names its own setting rather than sitting under a caption.
function ratePicker(picker: RatePicker, ownerId: string) {
	return {
		label: picker.label,
		bare: true,
		control: row(
			select({
				id: customId(TUNING_PANEL_ID, picker.action, ownerId),
				options: TUNING_RATES.map((rate) =>
					option({
						label: `${picker.label}: ${String(rate)}% of the usual ${picker.of}`,
						value: String(rate),
						description: picker.hint,
						selected: rate === picker.current,
					}),
				),
			}),
		),
	};
}

/** `/economy settings`: pay, starting money, robbing and the XP rate, each applied on the press. */
export function tuningPanel(tuning: ServerTuning, ownerId: string, note?: string): ContainerMessage {
	return settingsScreen({
		id: TUNING_PANEL_ID,
		ownerId,
		category: "economy",
		icon: "settings",
		title: "Economy and XP rates",
		status: "How this server's money and XP differ from the bot's own numbers.",
		...(note !== undefined ? { note } : {}),
		rows: [
			{
				label: "New accounts start with",
				value: formatMesos(tuning.startingWallet),
				action: { action: "wallet", label: "Change", style: ButtonStyle.Secondary },
			},
			{
				label: "New accounts can send",
				value:
					tuning.newAccountSend === 0 ? "No limit" : `${formatMesos(tuning.newAccountSend)} a day in their first week`,
				action: { action: "send", label: "Change", style: ButtonStyle.Secondary },
			},
			{
				label: "Robbing",
				value: tuning.robbing ? "On — members can `/rob` each other" : "Off",
				action: {
					action: "robbing",
					label: tuning.robbing ? "Turn off" : "Turn on",
					style: tuning.robbing ? ButtonStyle.Danger : ButtonStyle.Success,
				},
			},
			{
				label: "Bounties",
				value: !tuning.bounties
					? "Off"
					: tuning.robbing
						? "On — members can `/bounty` each other"
						: "On, but waiting for robbing",
				action: {
					action: "bounties",
					label: tuning.bounties ? "Turn off" : "Turn on",
					style: tuning.bounties ? ButtonStyle.Danger : ButtonStyle.Success,
				},
			},
		],
		pickers: [
			ratePicker(
				{ label: "Pay", hint: "Scales /daily, /work and /beg.", action: "pay", current: tuning.payRate, of: "pay" },
				ownerId,
			),
			ratePicker(
				{
					label: "Cooldowns",
					hint: "How long every economy cooldown lasts. 50% is twice as fast.",
					action: "pace",
					current: tuning.paceRate,
					of: "wait",
				},
				ownerId,
			),
			ratePicker(
				{
					label: "Passive income",
					hint: "Scales what houses, businesses and pets pay each hour.",
					action: "passive",
					current: tuning.passiveRate,
					of: "income",
				},
				ownerId,
			),
			ratePicker(
				{
					label: "Gathering",
					hint: "Scales what fishing, hunting and scouting pay.",
					action: "gather",
					current: tuning.gatherRate,
					of: "haul",
				},
				ownerId,
			),
			ratePicker(
				{
					label: "Pet strength",
					hint: "Scales every pet boost, perk, heist bonus and allowance.",
					action: "pets",
					current: tuning.petStrength,
					of: "strength",
				},
				ownerId,
			),
			ratePicker(
				{
					label: "Quests",
					hint: "Scales what daily quests and achievements pay.",
					action: "quests",
					current: tuning.questRate,
					of: "rewards",
				},
				ownerId,
			),
			ratePicker(
				{
					label: "XP",
					hint: "Scales the XP each message earns, before any boost role.",
					action: "xp",
					current: tuning.xpRate,
					of: "XP",
				},
				ownerId,
			),
			{
				label: "XP cooldown",
				bare: true,
				control: row(
					select({
						id: customId(TUNING_PANEL_ID, "cooldown", ownerId),
						options: XP_COOLDOWN_SECONDS.map((seconds) =>
							option({
								label: `XP cooldown: ${formatDurationLong(seconds * 1_000)}`,
								value: String(seconds),
								description: "How long after one message the next can earn XP.",
								selected: seconds === tuning.xpCooldownSeconds,
							}),
						),
					}),
				),
			},
		],
		footer: factsInline("A new starting amount applies to accounts opened from now on.", guideLink("owners")) ?? "",
	});
}
