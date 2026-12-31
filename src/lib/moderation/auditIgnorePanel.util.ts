import { ButtonStyle } from "discord.js";
import { customId } from "@core/button";
import { channelSelect, row } from "@lib/discord/components.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { IGNORABLE_TYPES } from "@lib/discord/ignoredChannels.util";
import { AUDIT_IGNORE_PANEL_ID } from "@lib/moderation/moderation.constants";
import { settingsScreen } from "@lib/settings/settingsScreen.util";
import { AUDIT_IGNORE_LIMIT } from "@testify/shared";

export interface AuditIgnorePanelState {
	/** False while the server has no audit log. */
	available: boolean;
	channelIds: string[];
	saved?: boolean;
}

function status(state: AuditIgnorePanelState): string {
	if (!state.available) return "Turn audit logging on first, so there is a log to leave channels out of.";
	if (state.channelIds.length === 0) return "Every channel is watched.";
	return `Not watching ${state.channelIds.map((id) => `<#${id}>`).join(", ")}.`;
}

/** The channels the audit log leaves out: one menu, applied as it is picked. */
export function auditIgnorePanel(state: AuditIgnorePanelState, ownerId: string): ContainerMessage {
	return settingsScreen({
		id: AUDIT_IGNORE_PANEL_ID,
		ownerId,
		category: "settings",
		icon: "hash",
		title: "Ignored channels",
		status: status(state),
		note:
			`${state.saved === true ? "Saved. " : ""}Messages, threads, voice activity and channel changes there are not logged. ` +
			"Deleting an ignored channel still is.",
		pickers: [
			{
				label: "Channels to ignore",
				hint: "Pick a category to ignore everything in it.",
				control: row(
					channelSelect({
						id: customId(AUDIT_IGNORE_PANEL_ID, "channels", ownerId),
						placeholder: "Choose channels or categories…",
						channelTypes: IGNORABLE_TYPES,
						minValues: 0,
						maxValues: AUDIT_IGNORE_LIMIT,
						defaultChannelIds: state.channelIds,
						disabled: !state.available,
					}),
				),
			},
		],
		actions: [{ action: "back", label: "Back to audit logging", style: ButtonStyle.Secondary }],
	});
}
