import { ButtonStyle } from "discord.js";
import { customId } from "@core/button";
import { plainIcon } from "@core/emoji";
import { ANTI_NUKE_PANEL_ID } from "@lib/antiNuke/antiNuke.constants";
import { channelSelect, mentionableSelect, option, row, select } from "@lib/discord/components.util";
import { withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { type ScreenRow, settingsScreen, statusDot, switchAction } from "@lib/settings/settingsScreen.util";
import {
	ANTI_NUKE_LIMITS,
	ANTI_NUKE_TIERS,
	type AntiNukeOverview,
	type AntiNukeTier,
	TIER_THRESHOLDS,
} from "@testify/shared";

export const TIER_NAMES: Readonly<Record<AntiNukeTier, string>> = {
	relaxed: "Relaxed",
	balanced: "Balanced",
	strict: "Strict",
};

/** What a tier does, as one line: the counts, then what happens on the instant ones. */
export function tierLine(tier: AntiNukeTier): string {
	const each = TIER_THRESHOLDS[tier];
	const instant = each.containInstant
		? "A bot added, a prune or a dangerous permission given is contained at once."
		: "A bot added, a prune or a dangerous permission given is only reported.";
	const timeout = each.timeOut ? " Whoever trips it is also timed out for 28 days." : "";
	const alarm =
		each.alarmPoints === null
			? ""
			: " If everybody together does too much, a server-wide alarm contains anybody's first one for an hour.";
	return `${String(each.removals)} bans or kicks, ${String(each.deletes)} channel or role deletions, or ${String(each.webhooks)} webhooks by one person in ${String(ANTI_NUKE_LIMITS.windowMinutes)} minutes. ${instant}${timeout}${alarm}`;
}

function trustedLine(settings: AntiNukeOverview): string {
	const people = [
		...settings.trustedUserIds.map((id) => `<@${id}>`),
		...settings.trustedRoleIds.map((id) => `<@&${id}>`),
	];
	return people.length === 0 ? "Nobody but the owner." : people.join(", ");
}

function warnings(settings: AntiNukeOverview): ScreenRow[] {
	const alarm: ScreenRow[] =
		settings.alarmUntil === null
			? []
			: [
					{
						label: `${plainIcon("alarm")} Server-wide alarm`,
						value: `Raised until <t:${String(Math.floor(Date.parse(settings.alarmUntil) / 1000))}:t>: anybody's first watched action is contained.`,
					},
				];
	return settings.botMissing.length === 0
		? alarm
		: [
				...alarm,
				{
					label: `${plainIcon("warning")} Worth fixing`,
					value: `I need ${settings.botMissing.join(", ")} to see and stop an attack. Give my role them, and keep it near the top.`,
				},
			];
}

export function antiNukePanel(
	settings: AntiNukeOverview,
	ownerId: string,
	options: { note?: string } = {},
): ContainerMessage & { allowedMentions: { parse: [] } } {
	return withoutPings(
		settingsScreen({
			id: ANTI_NUKE_PANEL_ID,
			ownerId,
			category: "moderation",
			title: `${plainIcon("shield")} Anti-nuke`,
			status: settings.enabled
				? `${statusDot(true)} — I watch the audit log for somebody tearing the server down, and stop them.`
				: `${statusDot(false)} — nothing is watched.`,
			...(options.note !== undefined ? { note: options.note } : {}),
			rows: [
				{ label: `Strictness: ${TIER_NAMES[settings.tier]}`, value: tierLine(settings.tier) },
				{
					label: "Alerts",
					value:
						settings.alertChannelId === null
							? "Sent to the owner by direct message only."
							: `Posted in <#${settings.alertChannelId}> and sent to the owner.`,
				},
				{ label: "Trusted", value: trustedLine(settings) },
				{
					label: `Automatic undo: ${settings.autoUndo ? "on" : "off"}`,
					value: settings.autoUndo
						? "Thirty seconds after an attack is contained, I put back what I can without waiting for anybody."
						: "Each alert has an Undo button that shows what I can put back before doing it.",
				},
				...warnings(settings),
			],
			pickers: [
				{
					label: "Strictness",
					control: row(
						select({
							id: customId(ANTI_NUKE_PANEL_ID, "tier", ownerId),
							placeholder: "Pick how strict…",
							options: ANTI_NUKE_TIERS.map((tier) =>
								option({ label: TIER_NAMES[tier], value: tier, selected: tier === settings.tier }),
							),
						}),
					),
				},
				{
					label: "Where alerts go",
					control: row(
						channelSelect({
							id: customId(ANTI_NUKE_PANEL_ID, "channel", ownerId),
							placeholder: "Pick a staff-only channel…",
							minValues: 0,
							maxValues: 1,
							...(settings.alertChannelId === null ? {} : { defaultChannelIds: [settings.alertChannelId] }),
						}),
					),
				},
				{
					label: "Trusted people and roles",
					hint: "Their actions are reported, never stopped.",
					control: row(
						mentionableSelect({
							id: customId(ANTI_NUKE_PANEL_ID, "trusted", ownerId),
							placeholder: "Pick people or roles to trust…",
							minValues: 0,
							maxValues: ANTI_NUKE_LIMITS.maxTrusted,
							defaultUserIds: settings.trustedUserIds,
							defaultRoleIds: settings.trustedRoleIds,
						}),
					),
				},
			],
			actions: [
				switchAction(settings.enabled),
				...(settings.alarmUntil === null
					? []
					: [{ action: "calm", label: "Stand the alarm down", style: ButtonStyle.Danger }]),
				{
					action: "autoundo",
					label: settings.autoUndo ? "Undo by hand" : "Undo automatically",
					style: ButtonStyle.Secondary,
				},
				{ action: "health", label: "Health check", style: ButtonStyle.Secondary },
				{ action: "back", label: "Staff levels", style: ButtonStyle.Secondary },
			],
			footer:
				"I never act against the owner, the trusted list or anybody whose role sits at or above mine; I tell you instead.",
		}),
	);
}
