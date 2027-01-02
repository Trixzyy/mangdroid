import { ButtonStyle } from "discord.js";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { channelSelect, option, roleSelect, row, select } from "@lib/discord/components.util";
import { withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { escapeMarkdown } from "@lib/format/format.util";
import {
	type ScreenAction,
	type ScreenRow,
	settingsScreen,
	statusDot,
	switchAction,
} from "@lib/settings/settingsScreen.util";
import { STAFF_PANEL_ID } from "@lib/staff/staff.constants";
import { LEVEL_NAMES } from "@lib/staff/staffActions.util";
import {
	actionsOf,
	LIMITED_ACTIONS,
	STAFF_ACTIONS,
	STAFF_LEVELS,
	STAFF_LIMITS,
	type StaffAction,
	type StaffOverview,
} from "@testify/shared";

export const ACTION_NAMES: Readonly<Record<StaffAction, string>> = {
	warn: "Warn",
	timeout: "Time out",
	cases: "Read cases",
	purge: "Manage messages and close mod mail",
	nickname: "Change nicknames",
	kick: "Kick",
	lock: "Lock channels",
	slowmode: "Set slowmode",
	ban: "Ban",
	unban: "Unban and decide ban appeals",
	softban: "Softban",
	roles: "Give and take roles",
};

const listOf = (roleIds: readonly string[]): string =>
	roleIds.length === 0 ? "no roles yet" : roleIds.map((roleId) => `<@&${roleId}>`).join(", ");

function whoDoesWhat(staff: StaffOverview): string {
	return STAFF_LEVELS.map((level) => {
		const can = actionsOf(level, staff.actions).map((action) => ACTION_NAMES[action].toLowerCase());
		return `**${LEVEL_NAMES[level]}** (${listOf(staff.levels[level])}): ${can.length === 0 ? "nothing" : can.join(", ")}`;
	}).join("\n");
}

function warnings(staff: StaffOverview): ScreenRow[] {
	const lines: string[] = [];
	if (staff.aboveBot.length > 0) {
		lines.push(
			`${listOf(staff.aboveBot)} sit at or above my role, so I cannot act against their holders. Move my role above them.`,
		);
	}
	if (staff.enabled && staff.stillHolding.length > 0) {
		lines.push(
			`${listOf(staff.stillHolding.map((entry) => entry.roleId))} still hold Discord's own moderation permissions, which skip my checks. Take them away once your staff use the commands.`,
		);
	}
	return lines.length === 0 ? [] : [{ label: `${icon("warning")} Worth fixing`, value: lines.join("\n") }];
}

function limitsLine(staff: StaffOverview): string {
	const each = LIMITED_ACTIONS.map((action) => {
		const limit = staff.limits[action];
		return `${ACTION_NAMES[action]} ${limit === 0 ? "not counted" : String(limit)}`;
	}).join(" · ");
	const where =
		staff.requestChannelId === null
			? "Past a limit the action is refused until the window passes; pick a channel below to ask for approval instead."
			: `Past a limit the action is posted in <#${staff.requestChannelId}> for another member of staff to approve.`;
	return `${each}\nPer person in ${String(STAFF_LIMITS.windowMinutes)} minutes; Administrator and the admin level get ${String(STAFF_LIMITS.adminMultiplier)} times as many, and the owner is never counted. ${where}`;
}

function suspendedRows(staff: StaffOverview): ScreenRow[] {
	if (staff.suspended.length === 0) return [];
	return [
		{
			label: `${icon("cross")} Suspended`,
			value: staff.suspended.map((entry) => `<@${entry.userId}> (${escapeMarkdown(entry.username)})`).join(", "),
		},
	];
}

/** The four level buttons appear once an action is picked, and the one it has now is shown pressed. */
function levelButtons(staff: StaffOverview, picked: StaffAction | undefined): ScreenAction[] {
	if (picked === undefined) return [];
	return STAFF_LEVELS.map((level) => ({
		action: "level",
		args: [picked, level],
		label: LEVEL_NAMES[level],
		style: staff.actions[picked] === level ? ButtonStyle.Primary : ButtonStyle.Secondary,
		disabled: staff.actions[picked] === level,
	}));
}

export function staffPanel(
	staff: StaffOverview,
	ownerId: string,
	options: { note?: string; picked?: StaffAction } = {},
): ContainerMessage & { allowedMentions: { parse: [] } } {
	const ready = STAFF_LEVELS.some((level) => staff.levels[level].length > 0);
	const status = staff.enabled
		? `${statusDot(true)} — staff run these commands through me without Discord's own permissions.`
		: ready
			? `${statusDot(false)} — every command asks Discord's own permission, as it always has.`
			: `${statusDot(false)} — give a level a role below, then turn it on.`;

	return withoutPings(
		settingsScreen({
			id: STAFF_PANEL_ID,
			ownerId,
			category: "moderation",
			icon: "shield",
			title: "Staff levels",
			status,
			...(options.note !== undefined ? { note: options.note } : {}),
			rows: [
				{ label: "Who can do what", value: whoDoesWhat(staff) },
				{ label: "Limits", value: limitsLine(staff) },
				...suspendedRows(staff),
				...warnings(staff),
			],
			pickers: [
				...STAFF_LEVELS.map((level) => ({
					label: `${LEVEL_NAMES[level]} roles`,
					control: row(
						roleSelect({
							id: customId(STAFF_PANEL_ID, "roles", level, ownerId),
							placeholder: `Roles that are ${LEVEL_NAMES[level].toLowerCase()}…`,
							minValues: 0,
							maxValues: STAFF_LIMITS.rolesPerLevel,
							...(staff.levels[level].length === 0 ? {} : { defaultRoleIds: staff.levels[level] }),
						}),
					),
				})),
				{
					label: "Change who may take an action",
					hint: "Pick an action, then the lowest level that may take it.",
					control: row(
						select({
							id: customId(STAFF_PANEL_ID, "pick", ownerId),
							placeholder: "Pick an action…",
							options: STAFF_ACTIONS.map((action) =>
								option({
									label: ACTION_NAMES[action],
									value: action,
									description: `${LEVEL_NAMES[staff.actions[action]]} and up`,
									selected: action === options.picked,
								}),
							),
						}),
					),
				},
				{
					label: "Where approval requests go",
					control: row(
						channelSelect({
							id: customId(STAFF_PANEL_ID, "channel", ownerId),
							placeholder: "Pick a staff-only channel…",
							minValues: 0,
							maxValues: 1,
							...(staff.requestChannelId === null ? {} : { defaultChannelIds: [staff.requestChannelId] }),
						}),
					),
				},
			],
			actions: [
				switchAction(staff.enabled, ready),
				// The level buttons take the row once an action is picked, so the row never needs a second line.
				...(options.picked === undefined
					? [
							{ action: "limits", label: "Change limits", style: ButtonStyle.Secondary },
							{ action: "antinuke", label: "Anti-nuke", style: ButtonStyle.Secondary },
						]
					: levelButtons(staff, options.picked)),
			],
			footer:
				"Owners and Administrator always pass. A staff member still cannot act on somebody whose highest role is at or above theirs. To show the slash commands to staff without the permission, add their roles to each command under Server Settings → Integrations; prefix commands work straight away.",
		}),
	);
}
