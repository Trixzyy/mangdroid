import { PermissionFlagsBits } from "discord.js";
import { defineButton } from "@core/button";
import { checkOpenControl, refusalText } from "@core/checks";
import { UserFacingError } from "@core/errors";
import {
	decideStaffRequest,
	findStaffRequest,
	findSuspension,
	liftSuspension,
} from "@database/repositories/staffRequestRepository";
import {
	countStrike,
	mayApprove,
	readStaffSettings,
	runApprovedRequest,
	STAFF_COMMAND,
	STAFF_REQUEST_ID,
	staffRequestPost,
	suspensionPost,
} from "@lib/staff";

export default defineButton({
	id: STAFF_REQUEST_ID,

	async run(interaction, context) {
		const guild = interaction.guild;
		if (guild === null || !interaction.isButton()) return;

		const refused = await checkOpenControl(
			context.client,
			{ userId: interaction.user.id, guildId: guild.id },
			STAFF_COMMAND,
		);
		if (refused !== null) throw new UserFacingError(refusalText(refused));

		const [target = ""] = context.args;

		if (context.action === "lift") {
			if (interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) !== true) {
				throw new UserFacingError("Only somebody with Administrator can lift a suspension.");
			}
			const standing = await findSuspension(guild.id, target);
			if (standing === null || !(await liftSuspension(guild.id, target, interaction.user.id))) {
				throw new UserFacingError("That suspension has already been lifted.");
			}
			await interaction.deferUpdate();
			await interaction.editReply(suspensionPost(standing, { by: interaction.user.username }));
			return;
		}

		if (context.action !== "approve" && context.action !== "deny") return;

		const request = await findStaffRequest(guild.id, target);
		if (request?.status !== "pending") {
			throw new UserFacingError("That request has already been decided or has run out.");
		}
		const settings = await readStaffSettings(guild.id);
		const presser = await guild.members.fetch(interaction.user.id);
		if (!mayApprove(presser, request, settings)) {
			throw new UserFacingError(
				request.requesterId === interaction.user.id
					? "Somebody else has to decide on your own request."
					: "Only staff at their level or above, who could take this action themselves, can decide on it.",
			);
		}

		await interaction.deferUpdate();
		const by = { id: interaction.user.id, username: interaction.user.username };
		const decided = await decideStaffRequest(
			guild.id,
			request.id,
			context.action === "approve" ? "approved" : "denied",
			by,
		);
		if (decided === null) throw new UserFacingError("That request was decided or ran out a moment ago.");

		if (decided.status === "denied") {
			await interaction.editReply(staffRequestPost(decided, { kind: "denied", by: by.username }));
			await countStrike(context.client, guild, decided);
			return;
		}

		const outcome = await runApprovedRequest(context.client, guild, decided);
		await interaction.editReply(staffRequestPost(decided, { kind: "approved", by: by.username, ...outcome }));
	},
});
