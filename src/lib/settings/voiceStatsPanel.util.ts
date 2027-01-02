import { ButtonStyle, ChannelType } from "discord.js";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { channelSelect, row } from "@lib/discord/components.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { VOICESTATS_PANEL_ID } from "@lib/settings/settings.constants";
import { type VoiceStatsPanelState } from "@lib/settings/settings.types";
import { channelValue, settingsScreen } from "@lib/settings/settingsScreen.util";

/** Live member and bot counts in voice channel names, from one screen. */

/** Voice channels only: the count is the channel's name, and text names cannot show it. */
const VOICE_TYPES = [ChannelType.GuildVoice, ChannelType.GuildStageVoice];

export function voiceStatsPanel(state: VoiceStatsPanelState, ownerId: string): ContainerMessage {
	const off = state.memberChannelId === null && state.botChannelId === null;
	const stuck = state.stuck ?? [];

	return settingsScreen({
		id: VOICESTATS_PANEL_ID,
		ownerId,
		category: "settings",
		icon: "chart",
		title: "Voice counters",
		status: off
			? "No counters yet. Pick a voice channel and I will keep its name up to date."
			: "The channel names below are rewritten whenever the counts change.",
		...(state.note !== undefined ? { note: state.note } : {}),
		rows: off
			? []
			: [
					{ label: "Members", value: channelValue(state.memberChannelId) },
					{ label: "Bots", value: channelValue(state.botChannelId) },
					...(stuck.length === 0
						? []
						: [
								{
									label: `${icon("warning")} I cannot rename every channel`,
									value: `Let me see, connect to and manage ${stuck.map(channelValue).join(" and ")}, or pick another.`,
								},
							]),
				],
		pickers: [
			{
				label: `${icon("community")} Member counter`,
				hint: "This channel is renamed to the member count. Deselect it to stop.",
				control: row(
					channelSelect({
						id: customId(VOICESTATS_PANEL_ID, "members", ownerId),
						placeholder: "Voice channel for the member count…",
						channelTypes: VOICE_TYPES,
						minValues: 0,
						...(state.memberChannelId !== null ? { defaultChannelIds: [state.memberChannelId] } : {}),
					}),
				),
			},
			{
				label: `${icon("chart")} Bot counter`,
				hint: "This one is renamed to how many bots are in the server.",
				control: row(
					channelSelect({
						id: customId(VOICESTATS_PANEL_ID, "bots", ownerId),
						placeholder: "Voice channel for the bot count…",
						channelTypes: VOICE_TYPES,
						minValues: 0,
						...(state.botChannelId !== null ? { defaultChannelIds: [state.botChannelId] } : {}),
					}),
				),
			},
		],
		actions: [
			{ action: "refresh", label: "Update now", disabled: off },
			{ action: "off", label: "Turn off", style: ButtonStyle.Danger, disabled: off },
		],
		footer: "Discord rate-limits channel renames to twice every ten minutes, so counts lag a little.",
	});
}
