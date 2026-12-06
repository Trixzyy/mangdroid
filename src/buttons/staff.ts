import { PermissionFlagsBits } from "discord.js";
import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { antiNukePanel, readAntiNukeOverview } from "@lib/antiNuke";
import { modalForm, redrawPanel } from "@lib/discord";
import {
	ACTION_NAMES,
	applyStaffSettings,
	LEVEL_NAMES,
	readStaffOverview,
	STAFF_PANEL_ID,
	staffPanel,
} from "@lib/staff";
import {
	isStaffAction,
	isStaffLevel,
	LIMITED_ACTIONS,
	type LimitedAction,
	STAFF_LIMITS,
	type StaffAction,
	type StaffPatch,
} from "@testify/shared";

export default defineButton({
	id: STAFF_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		const guild = interaction.guild;
		if (guild === null) return;

		// Staff levels hand out the power to ban, so only Administrator, as on the dashboard, may change them.
		if (interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) !== true) {
			throw new UserFacingError("You need Administrator to change staff levels.");
		}

		const ownerId = interaction.user.id;
		const [first, second] = context.args;

		if (interaction.isStringSelectMenu() && context.action === "pick") {
			const picked = interaction.values[0];
			if (!isStaffAction(picked)) return;
			await redrawPanel(interaction, staffPanel(await readStaffOverview(guild), ownerId, { picked }));
			return;
		}

		if (interaction.isButton() && context.action === "antinuke") {
			await redrawPanel(interaction, antiNukePanel(await readAntiNukeOverview(guild), ownerId));
			return;
		}

		if (interaction.isButton() && context.action === "limits") {
			const current = await readStaffOverview(guild);
			await interaction.showModal(
				modalForm({
					id: STAFF_PANEL_ID,
					action: "limits-save",
					args: [ownerId],
					title: `Limits per ${String(STAFF_LIMITS.windowMinutes)} minutes`,
					fields: LIMITED_ACTIONS.map((action) => ({
						id: action,
						label: `${ACTION_NAMES[action]} (0 counts nothing)`,
						value: String(current.limits[action]),
						required: true,
						maxLength: 3,
					})),
				}),
			);
			return;
		}

		let patch: StaffPatch;
		let note: string;
		let picked: StaffAction | undefined;

		if (interaction.isRoleSelectMenu() && context.action === "roles" && isStaffLevel(first)) {
			patch = { levels: { [first]: [...interaction.values] } };
			note =
				interaction.values.length === 0
					? `No role is ${LEVEL_NAMES[first].toLowerCase()} now.`
					: `${LEVEL_NAMES[first]} roles are saved.`;
		} else if (interaction.isButton() && context.action === "level" && isStaffAction(first) && isStaffLevel(second)) {
			patch = { actions: { [first]: second } };
			note = `${ACTION_NAMES[first]} is open to ${LEVEL_NAMES[second].toLowerCase()} and up.`;
			picked = first;
		} else if (interaction.isChannelSelectMenu() && context.action === "channel") {
			const channelId = interaction.values[0] ?? null;
			patch = { requestChannelId: channelId };
			note =
				channelId === null
					? "No request channel: an action past its limit is refused until the window passes."
					: `Requests past a limit go to <#${channelId}>.`;
		} else if (interaction.isModalSubmit() && context.action === "limits-save") {
			patch = { limits: limitsFrom((id) => interaction.fields.getTextInputValue(id)) };
			note = "Limits are saved.";
		} else if (interaction.isButton() && context.action === "toggle") {
			const current = await readStaffOverview(guild);
			patch = { enabled: !current.enabled };
			note = current.enabled
				? "Staff levels are off. Every command asks Discord's own permission again."
				: "Staff levels are on.";
		} else {
			return;
		}

		const saved = await applyStaffSettings(guild, patch, ownerId);
		await redrawPanel(interaction, staffPanel(saved, ownerId, { note, ...(picked === undefined ? {} : { picked }) }));
	},
});

function limitsFrom(read: (id: string) => string): Record<LimitedAction, number> {
	const limits = {} as Record<LimitedAction, number>;
	for (const action of LIMITED_ACTIONS) {
		const value = Number(read(action).trim());
		if (!Number.isInteger(value) || value < 0 || value > STAFF_LIMITS.maxPerWindow) {
			throw new UserFacingError(`Each limit is a whole number from 0 to ${String(STAFF_LIMITS.maxPerWindow)}.`);
		}
		limits[action] = value;
	}
	return limits;
}
