import { MessageFlags } from "discord.js";
import { defineButton } from "@core/button";
import { checkOpenControl, refusalText } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { findHeist } from "@database/repositories/heistRepository";
import { buyGear, callOffHeist, joinAnswer, joinHeist, playHeist, redrawHeist, HEIST_ID } from "@lib/economy";

export default defineButton({
	id: HEIST_ID,

	async run(interaction, context) {
		if (!interaction.isButton()) return;

		// Answered at once, so a crowd pressing together never waits on each other's database reads.
		await interaction.deferUpdate();

		// The server is the one pressed in; the one in the custom ID only has to agree with it.
		const { guildId } = interaction;
		if (guildId === null || context.args[0] !== guildId) {
			throw new UserFacingError("That heist has already finished.");
		}

		const refused = await checkOpenControl(context.client, { userId: interaction.user.id, guildId }, "heist");
		if (refused !== null) throw new UserFacingError(refusalText(refused));

		if (context.action === "start" || context.action === "calloff") {
			const heist = await findHeist(guildId);
			if (heist === null) throw new UserFacingError("That heist has already finished.");
			if (heist.leaderId !== interaction.user.id) {
				throw new UserFacingError("Only the person who started the heist can do that.");
			}

			if (context.action === "start") await playHeist(context.client, guildId);
			else await callOffHeist(context.client, guildId, "Whoever started it called it off.");
			return;
		}

		if (context.action === "gear") {
			const answer = await buyGear(guildId, interaction.user.id);
			await interaction.followUp({ content: answer, flags: MessageFlags.Ephemeral });
			await redrawHeist(context.client, guildId);
			return;
		}

		if (context.action !== "join") return;

		const outcome = await joinHeist(guildId, interaction.user.id);
		if (outcome.kind !== "joined") throw new UserFacingError(joinAnswer(outcome));

		await interaction.followUp({ content: joinAnswer(outcome), flags: MessageFlags.Ephemeral });
		await redrawHeist(context.client, guildId);
	},
});
