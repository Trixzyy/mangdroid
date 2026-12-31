import { ButtonStyle } from "discord.js";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { type AuditLogSettings } from "@database/models/auditLog.schema";
import { button, channelSelect, option, row, select, selectRow } from "@lib/discord/components.util";
import { container, containerMessage, divider, text } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { AUDIT_EVENT_LABELS } from "@lib/moderation/auditLabels.util";
import { AUDIT_IGNORE_PANEL_ID, AUDIT_MEDIA_PANEL_ID, AUDIT_PANEL_ID } from "@lib/moderation/moderation.constants";
import { type AuditDraft, type AuditPanelState } from "@lib/moderation/moderation.types";
import {
	AUDIT_EVENTS,
	type AuditEvent,
	auditIgnoredOf,
	collapseEnabled,
	isAuditEvent,
	resolveEnabled,
} from "@testify/shared";

/** Audit logging, as a panel you click rather than a list you type. */

/** Stands in for "no channel yet", because a custom ID part cannot be empty. */
const NO_CHANNEL = "-";

export { collapseEnabled, isAuditEvent, resolveEnabled };

/** Eighteen event names do not fit in a custom ID, but eighteen bits do: one per event, in base 36. */
export function encodeEvents(events: AuditEvent[]): string {
	let mask = 0;
	for (const event of events) mask |= 1 << AUDIT_EVENTS.indexOf(event);
	return mask.toString(36);
}

export function decodeEvents(token: string): AuditEvent[] {
	const mask = Number.parseInt(token, 36);
	if (Number.isNaN(mask) || mask <= 0) return [];

	return AUDIT_EVENTS.filter((_, index) => (mask & (1 << index)) !== 0);
}

/** Reads a draft back out of a custom ID's arguments. */
export function decodeDraft(args: string[]): AuditDraft {
	const [channelId = NO_CHANNEL, events = "0"] = args;
	return { channelId: channelId === NO_CHANNEL ? null : channelId, events: decodeEvents(events) };
}

export function hasUnsavedChanges(saved: AuditPanelState, draft: AuditDraft): boolean {
	if (saved.channelId !== draft.channelId) return true;

	const stored = resolveEnabled(saved.enabled);
	return stored.length !== draft.events.length || draft.events.some((event) => !stored.includes(event));
}

function labelsOf(events: AuditEvent[]): string {
	return events.map((event) => AUDIT_EVENT_LABELS[event].label).join(", ");
}

/** Every control carries the draft, so the next interaction knows what is on screen. */
function controlId(action: string, state: AuditPanelState, ownerId: string): string {
	const events = encodeEvents(resolveEnabled(state.enabled));
	return customId(AUDIT_PANEL_ID, action, state.channelId ?? NO_CHANNEL, events, ownerId);
}

/** Empty while every channel is watched, which needs no line of its own. */
function ignoredText(state: AuditPanelState): string {
	const ignored = state.ignored ?? [];
	return ignored.length === 0 ? "" : `\n-# Not watching ${ignored.map((id) => `<#${id}>`).join(", ")}`;
}

function ignoreButton(ownerId: string, disabled = false): ReturnType<typeof button> {
	return button({
		id: customId(AUDIT_IGNORE_PANEL_ID, "open", ownerId),
		label: "Ignored channels",
		icon: "hash",
		disabled,
	});
}

function summary(state: AuditPanelState): string {
	if (state.channelId === null) {
		return (
			`## ${icon("clipboard")} Audit logging\n` +
			"Pick a channel below to start logging server events.\n" +
			`-# ${AUDIT_EVENTS.length} event types available`
		);
	}

	const active = resolveEnabled(state.enabled);
	const scope = state.enabled.includes("all") ? "**every event**" : `**${active.length}** of ${AUDIT_EVENTS.length}`;

	if (state.dirty === true) {
		return (
			`## ${icon("clipboard")} Audit logging\n` +
			`Ready to log ${scope} to <#${state.channelId}>.\n` +
			`-# ${icon("warning")} Nothing is saved yet — press **Save** to apply these changes.`
		);
	}

	return (
		`## ${icon("clipboard")} Audit logging\n` +
		`Logging ${scope} to <#${state.channelId}>.\n` +
		(active.length === 0
			? `-# ${icon("warning")} No events selected, so nothing will be logged.`
			: `-# ${labelsOf(active)}`) +
		ignoredText(state)
	);
}

export function auditPanel(state: AuditPanelState, ownerId: string): ContainerMessage {
	const active = resolveEnabled(state.enabled);
	const noChannel = state.channelId === null;

	return containerMessage(
		container({
			category: "settings",
			parts: [
				text(summary(state)),
				...(typeof state.hint === "string" ? [text(`-# ${state.hint}`)] : []),
				divider(),
				row(
					channelSelect({
						id: controlId("channel", state, ownerId),
						placeholder: noChannel ? "Choose a log channel…" : "Move the log somewhere else…",
					}),
				),
				selectRow(
					select({
						id: controlId("events", state, ownerId),
						placeholder: "Choose which events to log…",
						// Zero logs nothing without losing the configured channel.
						minValues: 0,
						maxValues: AUDIT_EVENTS.length,
						disabled: noChannel,
						options: AUDIT_EVENTS.map((event) =>
							option({
								label: AUDIT_EVENT_LABELS[event].label,
								value: event,
								description: AUDIT_EVENT_LABELS[event].describes,
								selected: active.includes(event),
							}),
						),
					}),
				),
				row(
					button({
						id: controlId("save", state, ownerId),
						label: "Save",
						style: ButtonStyle.Success,
						disabled: noChannel || state.dirty !== true,
					}),
					button({
						id: controlId("all", state, ownerId),
						label: "Log everything",
						disabled: noChannel || active.length === AUDIT_EVENTS.length,
					}),
					button({
						id: controlId("none", state, ownerId),
						label: "Clear selection",
						disabled: noChannel || active.length === 0,
					}),
					button({
						id: controlId("off", state, ownerId),
						label: "Turn off",
						style: ButtonStyle.Danger,
						disabled: noChannel,
					}),
				),
				row(
					button({
						id: customId(AUDIT_MEDIA_PANEL_ID, "open", ownerId),
						label: "Media copies",
						icon: "image",
						// Copies hang off a saved log, so a draft not yet saved has nowhere for them to go.
						disabled: noChannel || state.dirty === true,
					}),
					ignoreButton(ownerId, noChannel || state.dirty === true),
				),
			],
		}),
	);
}

/** What Save renders: the configuration as written, with nothing still pending. */
export function auditSavedPanel(state: AuditPanelState, ownerId: string): ContainerMessage {
	const active = resolveEnabled(state.enabled);
	const scope = state.enabled.includes("all")
		? "**every event**"
		: `**${active.length}** of ${AUDIT_EVENTS.length} event types`;

	const parts: ContainerPart[] =
		active.length === 0
			? [
					text(
						`## ${icon("warning")} Audit logging saved, but silent\n` +
							`No events are selected, so nothing will be logged to <#${state.channelId}>.\n` +
							"-# Press Edit to pick some, or Turn off to stop logging altogether.",
					),
				]
			: [
					text(`## ${icon("check")} Audit logging is active\nSending ${scope} to <#${state.channelId}>.`),
					divider(),
					text(`**Now logging**\n${labelsOf(active)}${ignoredText(state)}`),
				];

	parts.push(
		divider(),
		row(
			button({ id: controlId("edit", state, ownerId), label: "Edit", style: ButtonStyle.Primary }),
			button({ id: customId(AUDIT_MEDIA_PANEL_ID, "open", ownerId), label: "Media copies", icon: "image" }),
			ignoreButton(ownerId),
			button({ id: controlId("off", state, ownerId), label: "Turn off", style: ButtonStyle.Danger }),
		),
	);

	return containerMessage(container({ category: "settings", parts }));
}

/** What a screen opened from the panel goes back to: the saved settings, or the empty panel when there are none. */
export function auditHomePanel(config: AuditLogSettings | null, ownerId: string): ContainerMessage {
	if (config === null) return auditPanel({ channelId: null, enabled: [], dirty: false }, ownerId);
	const ignored = auditIgnoredOf(config.ignoredChannelIds);
	return auditSavedPanel({ channelId: config.channelId, enabled: config.enabledLogs, ignored }, ownerId);
}
