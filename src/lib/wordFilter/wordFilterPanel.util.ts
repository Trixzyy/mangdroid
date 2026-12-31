import { ButtonStyle, ChannelType } from "discord.js";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { channelSelect, roleSelect, row } from "@lib/discord/components.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { capitalise } from "@lib/format/format.util";
import { type ScreenRow, settingsScreen, statusDot, switchAction } from "@lib/settings/settingsScreen.util";
import { TIER_LABELS, WORD_FILTER_PANEL_ID } from "@lib/wordFilter/wordFilter.constants";
import {
	handleAlikePatch,
	handledAlike,
	sharedRules,
	tierSettings,
	WORD_FILTER_LIMITS,
	WORD_TIERS,
	type WordFilterRules,
	type WordFilterSettings,
	type WordFilterTier,
} from "@testify/shared";

/** Which page is showing: the filter, what happens to a caught message, that list by list, or one list's rules. */
export type WordFilterTab = "general" | "rules" | "apart" | WordFilterTier;

const TABS: readonly string[] = ["general", "rules", "apart", ...WORD_TIERS];

/** The argument that says a control changes every list's rules rather than one's. */
export const EVERY_LIST = "all";

export function isWordFilterTab(value: string | undefined): value is WordFilterTab {
	return value !== undefined && TABS.includes(value);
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

/** What the filter does with what it catches, in a few words: "deletes, warns, times out for 1 hour". */
export function rulesSummary(rules: WordFilterRules): string {
	const parts: string[] = [];
	if (rules.actions.includes("delete")) parts.push("deletes");
	if (rules.actions.includes("warn")) parts.push("warns");
	if (rules.timeoutMinutes !== null) parts.push(`times out for ${minutesText(rules.timeoutMinutes)}`);
	if (rules.actions.includes("alert")) parts.push("tells staff");
	if (rules.names) parts.push("checks names");
	return parts.length === 0 ? "nothing yet" : parts.join(", ");
}

function yesNo(value: boolean): string {
	return value ? "Yes" : "No";
}

function warnings(settings: WordFilterSettings): { label: string; value: string }[] {
	const rows: { label: string; value: string }[] = settings.botMissing.map((need) => ({
		label: `${icon("warning")} I need a permission`,
		value: NEED_TEXT[need],
	}));
	if (!settings.alertCanSend)
		rows.push({
			label: `${icon("warning")} I cannot post alerts`,
			value: "Let me send messages in the alert channel, or pick another.",
		});
	return rows;
}

const LIST_HINTS: Record<WordFilterTier, string> = {
	slurs: "Racist and other hateful words.",
	profanity: "Everyday swearing.",
	custom: "Only the words you add.",
};

/** The order the lists are offered in; what a message is judged by first is `WORD_TIERS`. */
const LIST_ORDER: readonly WordFilterTier[] = ["slurs", "profanity", "custom"];

function wordCount(count: number): string {
	return count === 0 ? "_None yet_" : `${String(count)} word${count === 1 ? "" : "s"}`;
}

/** The parts every page shares. */
function page(
	ownerId: string,
	note?: string,
): { id: string; ownerId: string; category: "moderation"; icon: "shield"; note?: string } {
	return {
		id: WORD_FILTER_PANEL_ID,
		ownerId,
		category: "moderation",
		icon: "shield",
		...(note !== undefined ? { note } : {}),
	};
}

function filterStatus(settings: WordFilterSettings): string {
	const on = LIST_ORDER.filter((tier) => settings[tier]);
	return on.length === 0
		? `${statusDot(false)} — nothing is checked.`
		: `${statusDot(true)} — catching ${on.map((tier) => TIER_LABELS[tier].toLowerCase()).join(", ")}.`;
}

function generalPanel(settings: WordFilterSettings, ownerId: string, note?: string): ContainerMessage {
	return settingsScreen({
		...page(ownerId, note),
		title: "Word filter",
		status: filterStatus(settings),
		rows: [
			...LIST_ORDER.map((tier) => ({
				label: TIER_LABELS[tier],
				value: `${settings[tier] ? "On" : "Off"} — ${LIST_HINTS[tier]}`,
				action: {
					...switchAction(settings[tier], tier !== "custom" || settings.customWords.length > 0),
					action: "list",
					args: [tier],
				},
			})),
			{
				label: "Your words",
				value: wordCount(settings.customWords.length),
				action: { action: "words", label: "Edit" },
			},
			{
				label: "Allowed words",
				value:
					settings.allowWords.length === 0
						? "_None_ — innocent words that look like listed ones go here."
						: settings.allowWords.slice(0, 15).join(", ") + (settings.allowWords.length > 15 ? "…" : ""),
				action: { action: "allow", label: "Edit" },
			},
			{
				label: "What happens",
				value: handledAlike(settings)
					? capitalise(rulesSummary(sharedRules(settings)))
					: "Set list by list, so some are handled differently.",
				action: { action: "tab", label: "Change", args: ["rules"] },
			},
			...warnings(settings),
		],
		pickers: [
			{
				label: "Never checked: roles",
				hint: "Members with Manage Server are never checked anyway.",
				control: exemptRoles("general", settings.exemptRoleIds, ownerId),
			},
			{
				label: "Never checked: channels",
				hint: "A channel's threads are left alone with it.",
				control: exemptChannels("general", settings.exemptChannelIds, ownerId),
			},
		],
		footer: "Look-alike letters, spaces and symbols are seen through. Nothing anybody writes is stored.",
	});
}

function exemptRoles(tab: WordFilterTab, roleIds: string[], ownerId: string): ReturnType<typeof row> {
	return row(
		roleSelect({
			id: customId(WORD_FILTER_PANEL_ID, "roles", tab, ownerId),
			placeholder: "Roles the filter leaves alone…",
			minValues: 0,
			maxValues: WORD_FILTER_LIMITS.maxExemptRoles,
			defaultRoleIds: roleIds,
		}),
	);
}

function exemptChannels(tab: WordFilterTab, channelIds: string[], ownerId: string): ReturnType<typeof row> {
	return row(
		channelSelect({
			id: customId(WORD_FILTER_PANEL_ID, "channels", tab, ownerId),
			placeholder: "Channels the filter leaves alone…",
			channelTypes: CHANNEL_TYPES,
			minValues: 0,
			maxValues: WORD_FILTER_LIMITS.maxExemptChannels,
			defaultChannelIds: channelIds,
		}),
	);
}

/** The five rules, for one list or, with `EVERY_LIST`, for the whole filter. */
function ruleRows(rules: WordFilterRules, target: WordFilterTier | typeof EVERY_LIST): ScreenRow[] {
	const toggle = (action: string, label: string, value: boolean): ScreenRow => ({
		label,
		value: yesNo(value),
		action: { action, label: value ? "Stop" : "Start", args: [target] },
	});

	return [
		toggle("delete", "Delete the message", rules.actions.includes("delete")),
		toggle("warn", "Warn the member (your warning steps apply)", rules.actions.includes("warn")),
		{
			label: "Time them out",
			value: rules.timeoutMinutes === null ? "No" : `For ${minutesText(rules.timeoutMinutes)}`,
			action: { action: "timeout", label: "Change", args: [target] },
		},
		toggle("alert", "Tell staff in the alert channel", rules.actions.includes("alert")),
		toggle("names", "Check nicknames and display names", rules.names),
	];
}

/** What happens to a caught message: one set of rules, or a row for each list while they are set apart. */
function rulesPanel(settings: WordFilterSettings, apart: boolean, ownerId: string, note?: string): ContainerMessage {
	const alike = handledAlike(settings);
	return settingsScreen({
		...page(ownerId, note),
		title: "Word filter · What happens",
		status: apart
			? "Each list has its own rules. Handling them alike gives them all the rules of the first one that is on, and only skips the roles and channels they all skip."
			: "The same for everything the filter catches.",
		rows: [
			...(apart
				? WORD_TIERS.map((tier) => ({
						label: TIER_LABELS[tier],
						value: settings[tier] ? `On — ${rulesSummary(tierSettings(settings, tier))}` : "Off",
						action: { action: "tab", label: "Open", args: [tier] },
					}))
				: ruleRows(sharedRules(settings), EVERY_LIST)),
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
		],
		actions: [
			!apart
				? { action: "tab", label: "Set each list apart", style: ButtonStyle.Secondary, args: ["apart"] }
				: alike
					? { action: "tab", label: "Handle them alike", args: ["rules"] }
					: { action: "alike", label: "Handle them alike", disabled: handleAlikePatch(settings) === null },
			{ action: "tab", label: "Back", style: ButtonStyle.Secondary, args: ["general"] },
		],
	});
}

function tierPanel(
	settings: WordFilterSettings,
	tier: WordFilterTier,
	ownerId: string,
	note?: string,
): ContainerMessage {
	const current = tierSettings(settings, tier);

	return settingsScreen({
		...page(ownerId, note),
		title: `Word filter · ${TIER_LABELS[tier]}`,
		status: `${statusDot(current.enabled)} — ${LIST_HINTS[tier]}`,
		rows: [...ruleRows(current, tier), ...warnings(settings)],
		pickers: [
			{ label: "Roles this list leaves alone", control: exemptRoles(tier, current.exemptRoleIds, ownerId) },
			{ label: "Channels this list leaves alone", control: exemptChannels(tier, current.exemptChannelIds, ownerId) },
		],
		actions: [
			{ ...switchAction(current.enabled, tier !== "custom" || settings.customWords.length > 0), args: [tier] },
			{ action: "tab", label: "Back", style: ButtonStyle.Secondary, args: ["apart"] },
		],
	});
}

export function wordFilterPanel(
	settings: WordFilterSettings,
	ownerId: string,
	tab: WordFilterTab = "general",
	note?: string,
): ContainerMessage {
	if (tab === "general") return generalPanel(settings, ownerId, note);
	if (tab === "rules" || tab === "apart") {
		return rulesPanel(settings, tab === "apart" || !handledAlike(settings), ownerId, note);
	}
	return tierPanel(settings, tab, ownerId, note);
}

/** The next timeout a tier cycles to: none, then each length in turn, then none again. */
export function nextTimeout<T extends number>(current: T | null, lengths: readonly T[]): T | null {
	if (current === null) return lengths[0] ?? null;
	const index = lengths.indexOf(current);
	return index === -1 || index === lengths.length - 1 ? null : (lengths[index + 1] ?? null);
}
