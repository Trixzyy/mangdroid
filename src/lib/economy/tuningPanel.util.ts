import { ButtonStyle } from "discord.js";
import { customId } from "@core/button";
import { option, row, select } from "@lib/discord/components.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { TUNING_PANEL_ID } from "@lib/economy/economy.constants";
import { formatDurationLong, formatNumber } from "@lib/format/format.util";
import { settingsScreen } from "@lib/settings/settingsScreen.util";
import { type ServerTuning, TUNING_RATES, XP_COOLDOWN_SECONDS } from "@testify/shared";

function rateSelect(action: string, current: number, ownerId: string, describe: (rate: number) => string) {
	return row(
		select({
			id: customId(TUNING_PANEL_ID, action, ownerId),
			options: TUNING_RATES.map((rate) =>
				option({ label: describe(rate), value: String(rate), selected: rate === current }),
			),
		}),
	);
}

/** `/economy settings`: pay, starting money, robbing and the XP rate, each applied on the press. */
export function tuningPanel(tuning: ServerTuning, ownerId: string, note?: string): ContainerMessage {
	return settingsScreen({
		id: TUNING_PANEL_ID,
		ownerId,
		category: "economy",
		title: "⚙️ Economy and XP rates",
		status: "How this server's money and XP differ from the bot's own numbers.",
		...(note !== undefined ? { note } : {}),
		rows: [
			{
				label: "New accounts start with",
				value: formatNumber(tuning.startingWallet),
				action: { action: "wallet", label: "Change", style: ButtonStyle.Secondary },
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
			{
				label: "Pay",
				hint: "Scales /daily, /work and /beg.",
				control: rateSelect("pay", tuning.payRate, ownerId, (rate) => `${String(rate)}% of the usual pay`),
			},
			{
				label: "Cooldowns",
				hint: "How long every economy cooldown lasts. 50% is twice as fast.",
				control: rateSelect("pace", tuning.paceRate, ownerId, (rate) => `${String(rate)}% of the usual wait`),
			},
			{
				label: "Passive income",
				hint: "Scales what houses, businesses and pets pay each hour.",
				control: rateSelect(
					"passive",
					tuning.passiveRate,
					ownerId,
					(rate) => `${String(rate)}% of the usual passive income`,
				),
			},
			{
				label: "Gathering",
				hint: "Scales what fishing, hunting and scouting pay.",
				control: rateSelect("gather", tuning.gatherRate, ownerId, (rate) => `${String(rate)}% of the usual haul`),
			},
			{
				label: "Pet strength",
				hint: "Scales every pet boost, perk, heist bonus and allowance.",
				control: rateSelect("pets", tuning.petStrength, ownerId, (rate) => `${String(rate)}% of the usual strength`),
			},
			{
				label: "Quests",
				hint: "Scales what daily quests and achievements pay.",
				control: rateSelect("quests", tuning.questRate, ownerId, (rate) => `${String(rate)}% of the usual rewards`),
			},
			{
				label: "XP",
				hint: "Scales the XP each message earns, before any boost role.",
				control: rateSelect("xp", tuning.xpRate, ownerId, (rate) => `${String(rate)}% of the usual XP`),
			},
			{
				label: "XP cooldown",
				hint: "How long after one message the next can earn XP.",
				control: row(
					select({
						id: customId(TUNING_PANEL_ID, "cooldown", ownerId),
						options: XP_COOLDOWN_SECONDS.map((seconds) =>
							option({
								label: formatDurationLong(seconds * 1_000),
								value: String(seconds),
								selected: seconds === tuning.xpCooldownSeconds,
							}),
						),
					}),
				),
			},
		],
		footer: "A new starting amount applies to accounts opened from now on.",
	});
}
