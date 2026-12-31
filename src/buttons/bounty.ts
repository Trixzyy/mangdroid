import { MessageFlags } from "discord.js";
import { defineButton } from "@core/button";
import { checkOpenControl, refusalText } from "@core/checks";
import { UserFacingError } from "@core/errors";
import {
	BOUNTY_ID,
	callOffRaid,
	joinRaidAs,
	lockRaid,
	playRaid,
	raidJoinAnswer,
	redrawRaid,
	requireBounties,
	startRaid,
} from "@lib/economy";

export default defineButton({
	id: BOUNTY_ID,

	async run(interaction, context) {
		if (!interaction.isButton()) return;

		// Answered at once, so a crowd pressing together never waits on each other's database reads.
		await interaction.deferUpdate();

		const [guildId, targetId, leaderId] = context.args;
		if (guildId === undefined || targetId === undefined) throw new UserFacingError("That raid has already finished.");

		const refused = await checkOpenControl(context.client, { userId: interaction.user.id, guildId }, "bounty");
		if (refused !== null) throw new UserFacingError(refusalText(refused));

		if (context.action === "lock") {
			if (interaction.user.id !== targetId)
				throw new UserFacingError("Only the member being raided can lock their vault.");
			await lockRaid(context.client, guildId, targetId);
			return;
		}

		if (context.action === "start" || context.action === "calloff") {
			if (leaderId !== interaction.user.id) throw new UserFacingError("Only the person leading the raid can do that.");
			if (context.action === "start") await playRaid(context.client, guildId, targetId);
			else await callOffRaid(context.client, guildId, targetId, "Whoever led it called it off.");
			return;
		}

		if (context.action !== "join" && context.action !== "open") return;
		await requireBounties(guildId);

		if (context.action === "open") {
			const start = { guildId, channelId: interaction.channelId, leaderId: interaction.user.id, targetId };
			await startRaid(context.client, start, (message) => interaction.followUp(message));
			// The raid takes the Wanted post's place; it is a new message because an edit would not ping the target.
			await interaction.deleteReply().catch(() => undefined);
			return;
		}

		const outcome = await joinRaidAs(guildId, targetId, interaction.user.id);
		if (outcome.kind !== "joined") throw new UserFacingError(raidJoinAnswer(outcome));

		await interaction.followUp({ content: raidJoinAnswer(outcome), flags: MessageFlags.Ephemeral });
		await redrawRaid(context.client, guildId, targetId);
	},
});
