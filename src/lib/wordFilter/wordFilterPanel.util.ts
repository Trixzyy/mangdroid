import { ButtonStyle, ChannelType } from "discord.js";
import { customId } from "@core/button";
import { plainIcon } from "@core/emoji";
import { channelSelect, roleSelect, row } from "@lib/discord/components.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { channelValue, settingsScreen, statusDot, switchAction } from "@lib/settings/settingsScreen.util";
import { TIER_LABELS, WORD_FILTER_PANEL_ID } from "@lib/wordFilter/wordFilter.constants";
import {
	tierSettings,
	WORD_FILTER_LIMITS,
	WORD_TIERS,
	type WordFilterSettings,
	type WordFilterTier,
	type WordFilterTierSettings,
} from "@testify/shared";

/** Which page of the panel is showing: the whole filter, or one tier. */
export type WordFilterTab = "general" | WordFilterTier;

export function isWordFilterTab(value: string | undefined): value is WordFilterTab {
	return value === "general" || WORD_TIERS.some((tier) => tier === value);
}

const NEED_TEXT = {
	ManageMessages: "Manage Messages, to delete messages",
	ModerateMembers: "Timeout Members, to time members out",
	ManageNicknames: "Manage Nicknames, to rename members",
	ManageGuild: "Manage Server, to keep the AutoMod rule",
} as const;

const CHANNEL_TYPES = [
	ChannelType.GuildText,
	ChannelType.GuildAnnouncement,
	ChannelType.GuildForum,
	ChannelType.GuildVoice,
	ChannelType.GuildStageVoice,
	ChannelType.GuildCategory,
];

function minutesText(minutes: number): string {
	if (minutes % 1_440 === 0) return `${String(minutes / 1_440)} day${minutes === 1_440 ? "" : "s"}`;
	if (minutes % 60 === 0) return `${String(minutes / 60)} hour${minutes === 60 ? "" : "s"}`;
	return `${String(minutes)} minutes`;
}

/** What a tier does, in a few words: "deletes, warns, times out for 1 hour". */
export function tierSummary(settings: WordFilterTierSettings): string {
	if (!settings.enabled) return "Off";
	const parts: string[] = [];
	if (settings.actions.includes("delete")) parts.push("deletes");
	if (settings.actions.includes("warn")) parts.push("warns");
	if (settings.timeoutMinutes !== null) parts.push(`times out for ${minutesText(settings.timeoutMinutes)}`);
	if (settings.actions.includes("alert")) parts.push("tells staff");
	if (settings.names) parts.push("checks names");
	return parts.length === 0 ? "On, but does nothing yet" : `On — ${parts.join(", ")}`;
}

function yesNo(value: boolean): string {
	return value ? "Yes" : "No";
}

function warnings(settings: WordFilterSettings): { label: string; value: string }[] {
	const rows: { label: string; value: string }[] = settings.botMissing.map((need) => ({
		label: `${plainIcon("warning")} I need a permission`,
		value: NEED_TEXT[need],
	}));
	if (!settings.alertCanSend)
		rows.push({
			label: `${plainIcon("warning")} I cannot post alerts`,
			value: "Let me send messages in the alert channel, or pick another.",
		});
	return rows;
}

function generalPanel(settings: WordFilterSettings, ownerId: string, note?: string): ContainerMessage {
	const on = WORD_TIERS.filter((tier) => settings[tier]);
	const status =
		on.length === 0
			? `${statusDot(false)} — every list is off.`
			: `${statusDot(true)} — checking for ${on.map((tier) => TIER_LABELS[tier].toLowerCase()).join(", ")}.`;

	return settingsScreen({
		id: WORD_FILTER_PANEL_ID,
		ownerId,
		category: "moderation",
		title: `${plainIcon("shield")} Word filter`,
		status,
		...(note !== undefined ? { note } : {}),
		rows: [
			...WORD_TIERS.map((tier) => ({
				label: TIER_LABELS[tier],
				value: tierSummary(tierSettings(settings, tier)),
				action: { action: "tab", label: "Open", args: [tier] },
			})),
			{
				label: "Check edited messages",
				value: yesNo(settings.checkEdits),
				action: { action: "edits", label: settings.checkEdits ? "Stop" : "Start" },
			},
			{
				label: "Also block slurs in Discord's AutoMod",
				value: settings.nativeSync
					? "On — plain spellings are blocked before anyone sees them."
					: "Off — uses one of the server's six keyword rules.",
				action: { action: "native", label: settings.nativeSync ? "Stop" : "Start" },
			},
			{
				label: "Allowed words",
				value:
					settings.allowWords.length === 0
						? "_None_ — innocent words that look like listed ones go here."
						: settings.allowWords.slice(0, 15).join(", ") + (settings.allowWords.length > 15 ? "…" : ""),
				action: { action: "allow", label: "Edit" },
			},
			{ label: "Alerts go to", value: channelValue(settings.alertChannelId) },
			...warnings(settings),
		],
		pickers: [
			{
				label: "Alert channel",
				hint: "Where staff are told what was caught. The word is shown redacted, and the message is never quoted.",
				control: row(
					channelSelect({
						id: customId(WORD_FILTER_PANEL_ID, "alert", ownerId),
						placeholder: "Channel for alerts…",
						minValues: 0,
						...(settings.alertChannelId === null ? {} : { defaultChannelIds: [settings.alertChannelId] }),
					}),
				),
			},
			{
				label: "Never checked: roles",
				hint: "Members with Manage Server are never checked anyway.",
				control: row(
					roleSelect({
						id: customId(WORD_FILTER_PANEL_ID, "roles", "general", ownerId),
						placeholder: "Roles the filter leaves alone…",
						minValues: 0,
						maxValues: WORD_FILTER_LIMITS.maxExemptRoles,
						defaultRoleIds: settings.exemptRoleIds,
					}),
				),
			},
			{
				label: "Never checked: channels",
				hint: "A channel's threads are left alone with it.",
				control: row(
					channelSelect({
						id: customId(WORD_FILTER_PANEL_ID, "channels", "general", ownerId),
						placeholder: "Channels the filter leaves alone…",
						channelTypes: CHANNEL_TYPES,
						minValues: 0,
						maxValues: WORD_FILTER_LIMITS.maxExemptChannels,
						defaultChannelIds: settings.exemptChannelIds,
					}),
				),
			},
		],
		footer: "Slurs are on in every server unless you turn them off. Nothing anybody writes is stored.",
	});
}

function tierPanel(
	settings: WordFilterSettings,
	tier: WordFilterTier,
	ownerId: string,
	note?: string,
): ContainerMessage {
	const current = tierSettings(settings, tier);
	const toggle = (
		action: string,
		label: string,
		value: boolean,
	): { label: string; value: string; action: { action: string; label: string; args: string[] } } => ({
		label,
		value: yesNo(value),
		action: { action, label: value ? "Stop" : "Start", args: [tier] },
	});

	return settingsScreen({
		id: WORD_FILTER_PANEL_ID,
		ownerId,
		category: "moderation",
		title: `${plainIcon("shield")} Word filter · ${TIER_LABELS[tier]}`,
		status: `${statusDot(current.enabled)} — ${tierSummary(current)}.`,
		...(note !== undefined ? { note } : {}),
		rows: [
			...(tier === "custom"
				? [
						{
							label: "Your words",
							value:
								settings.customWords.length === 0
									? "_None yet_"
									: `${String(settings.customWords.length)} word${settings.customWords.length === 1 ? "" : "s"}`,
							action: { action: "words", label: "Edit", args: [tier] },
						},
					]
				: []),
			toggle("delete", "Delete the message", current.actions.includes("delete")),
			toggle("warn", "Warn the member (your warning steps apply)", current.actions.includes("warn")),
			{
				label: "Time them out",
				value: current.timeoutMinutes === null ? "No" : `For ${minutesText(current.timeoutMinutes)}`,
				action: { action: "timeout", label: "Change", args: [tier] },
			},
			toggle("alert", "Tell staff in the alert channel", current.actions.includes("alert")),
			toggle("names", "Check nicknames and display names", current.names),
			...warnings(settings),
		],
		pickers: [
			{
				label: "Roles this list leaves alone",
				control: row(
					roleSelect({
						id: customId(WORD_FILTER_PANEL_ID, "roles", tier, ownerId),
						placeholder: "Exempt roles…",
						minValues: 0,
						maxValues: WORD_FILTER_LIMITS.maxExemptRoles,
						defaultRoleIds: current.exemptRoleIds,
					}),
				),
			},
			{
				label: "Channels this list leaves alone",
				control: row(
					channelSelect({
						id: customId(WORD_FILTER_PANEL_ID, "channels", tier, ownerId),
						placeholder: "Exempt channels…",
						channelTypes: CHANNEL_TYPES,
						minValues: 0,
						maxValues: WORD_FILTER_LIMITS.maxExemptChannels,
						defaultChannelIds: current.exemptChannelIds,
					}),
				),
			},
		],
		actions: [
			{ ...switchAction(current.enabled, tier !== "custom" || settings.customWords.length > 0), args: [tier] },
			{ action: "tab", label: "Back", style: ButtonStyle.Secondary, args: ["general"] },
		],
	});
}

export function wordFilterPanel(
	settings: WordFilterSettings,
	ownerId: string,
	tab: WordFilterTab = "general",
	note?: string,
): ContainerMessage {
	return tab === "general" ? generalPanel(settings, ownerId, note) : tierPanel(settings, tab, ownerId, note);
}

/** The next timeout a tier cycles to: none, then each length in turn, then none again. */
export function nextTimeout<T extends number>(current: T | null, lengths: readonly T[]): T | null {
	if (current === null) return lengths[0] ?? null;
	const index = lengths.indexOf(current);
	return index === -1 || index === lengths.length - 1 ? null : (lengths[index + 1] ?? null);
}
