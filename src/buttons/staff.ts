import { PermissionFlagsBits } from "discord.js";
import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { redrawPanel } from "@lib/discord";
import {
	ACTION_NAMES,
	applyStaffSettings,
	LEVEL_NAMES,
	readStaffOverview,
	STAFF_PANEL_ID,
	staffPanel,
} from "@lib/staff";
import { isStaffAction, isStaffLevel, type StaffAction, type StaffPatch } from "@testify/shared";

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
