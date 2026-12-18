import { ButtonStyle, ChannelType } from "discord.js";
import { customId } from "@core/button";
import { plainIcon } from "@core/emoji";
import { channelSelect, option, row, select, selectRow } from "@lib/discord/components.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { AUDIT_MEDIA_PANEL_ID } from "@lib/moderation/moderation.constants";
import { settingsScreen, switchAction } from "@lib/settings/settingsScreen.util";
import {
	AUDIT_MEDIA_KINDS,
	AUDIT_MEDIA_LIMITS,
	type AuditMediaChannelMode,
	type AuditMediaKind,
	type AuditMediaResponse,
} from "@testify/shared";

export const MEDIA_KIND_LABELS: Record<AuditMediaKind, string> = {
	image: "Images",
	gif: "GIFs",
	voice: "Voice messages",
	video: "Videos",
	audio: "Other audio",
};

const MODE_LABELS: Record<AuditMediaChannelMode, string> = {
	all: "Every channel",
	only: "Only the channels below",
	except: "Every channel but those below",
};

export function keepLabel(minutes: number): string {
	if (minutes < 60) return `${String(minutes)} minutes`;
	const hours = minutes / 60;
	return hours === 1 ? "1 hour" : `${String(hours)} hours`;
}

function listOf(kinds: AuditMediaKind[]): string {
	const names = kinds.map((kind) => MEDIA_KIND_LABELS[kind].toLowerCase());
	return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}

export interface AuditMediaPanelState extends AuditMediaResponse {
	logChannelId: string | null;
	note?: string;
}

function status(state: AuditMediaPanelState): string {
	if (!state.available) return "Turn audit logging on first, so copies have somewhere to go.";
	const { media } = state;
	if (!media.enabled) return "Off. Deleted media is listed by name, type and size only.";
	const size = Math.min(media.maxMb, state.uploadMb);
	return (
		`On. Copies of ${listOf(media.kinds)} up to ${String(size)} MB are kept for ${keepLabel(media.keepMinutes)} ` +
		`and re-posted to <#${state.logChannelId ?? ""}> when the message is deleted or the file is removed.`
	);
}

/** Media copies for the audit log: a switch and four choices, each applied as it is picked. */
export function auditMediaPanel(state: AuditMediaPanelState, ownerId: string): ContainerMessage {
	const { media } = state;
	const editable = state.available;
	const id = (action: string): string => customId(AUDIT_MEDIA_PANEL_ID, action, ownerId);
	const notes = [
		...(state.note === undefined ? [] : [state.note]),
		...(state.hostAllows ? [] : ["The bot's host has turned media copies off for this bot."]),
		"Everyone who can see the log channel will see re-posted copies. A restart clears every copy.",
	];

	return settingsScreen({
		id: AUDIT_MEDIA_PANEL_ID,
		ownerId,
		category: "settings",
		title: `${plainIcon("image")} Media copies`,
		status: status(state),
		note: notes.join(" "),
		pickers: [
			{
				label: "What to keep",
				control: selectRow(
					select({
						id: id("kinds"),
						placeholder: "Choose what to keep copies of…",
						minValues: 1,
						maxValues: AUDIT_MEDIA_KINDS.length,
						disabled: !editable,
						options: AUDIT_MEDIA_KINDS.map((kind) =>
							option({ label: MEDIA_KIND_LABELS[kind], value: kind, selected: media.kinds.includes(kind) }),
						),
					}),
				),
			},
			{
				label: "Largest file",
				hint: `This server can post files up to ${String(state.uploadMb)} MB, so nothing larger is kept.`,
				control: selectRow(
					select({
						id: id("size"),
						placeholder: "Largest file to keep…",
						disabled: !editable,
						options: AUDIT_MEDIA_LIMITS.maxMbChoices.map((mb) =>
							option({ label: `${String(mb)} MB`, value: String(mb), selected: mb === media.maxMb }),
						),
					}),
				),
			},
			{
				label: "Keep for",
				control: selectRow(
					select({
						id: id("keep"),
						placeholder: "How long to keep a copy…",
						disabled: !editable,
						options: AUDIT_MEDIA_LIMITS.keepMinutesChoices.map((minutes) =>
							option({
								label: keepLabel(minutes),
								value: String(minutes),
								selected: minutes === media.keepMinutes,
							}),
						),
					}),
				),
			},
			{
				label: "Channels",
				control: selectRow(
					select({
						id: id("mode"),
						placeholder: "Which channels…",
						disabled: !editable,
						options: (Object.keys(MODE_LABELS) as AuditMediaChannelMode[]).map((mode) =>
							option({ label: MODE_LABELS[mode], value: mode, selected: mode === media.channelMode }),
						),
					}),
				),
			},
			...(media.channelMode === "all"
				? []
				: [
						{
							label: media.channelMode === "only" ? "Keep copies from" : "Never keep copies from",
							control: row(
								channelSelect({
									id: id("channels"),
									placeholder: "Choose channels…",
									channelTypes: [
										ChannelType.GuildText,
										ChannelType.GuildAnnouncement,
										ChannelType.GuildVoice,
										ChannelType.GuildForum,
									],
									minValues: 0,
									maxValues: AUDIT_MEDIA_LIMITS.maxChannels,
									defaultChannelIds: media.channelIds,
									disabled: !editable,
								}),
							),
						},
					]),
		],
		actions: [
			switchAction(media.enabled, editable && state.hostAllows),
			{ action: "back", label: "Back to audit logging", style: ButtonStyle.Secondary },
		],
	});
}
