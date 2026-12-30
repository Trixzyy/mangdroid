import { defineButton } from "@core/button";
import { checkOpenControl, refusalText } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { isRobberyStyle, ROB_ID, robMember, takeRevenge } from "@lib/economy";

export default defineButton({
	id: ROB_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (!interaction.isButton()) return;
		await interaction.deferUpdate();

		const { guildId, user } = interaction;
		const [otherId, ...rest] = context.args;
		if (guildId === null || otherId === undefined) throw new UserFacingError("That robbery is over.");
		const refused = await checkOpenControl(context.client, { userId: user.id, guildId }, "rob");
		if (refused !== null) throw new UserFacingError(refusalText(refused));

		const other = await context.client.users.fetch(otherId);

		if (context.action === "back") {
			const [stolen, id] = rest;
			if (id === undefined || !Number.isSafeInteger(Number(stolen))) throw new UserFacingError("That robbery is over.");
			const answer = await takeRevenge({ guildId, victim: user, robber: other, stolen: Number(stolen), id });
			await interaction.followUp(answer);
			await interaction.editReply({ components: [] }).catch(() => undefined);
			return;
		}

		if (!isRobberyStyle(context.action)) return;
		const answer = await robMember({ guildId, robber: user, target: other }, context.action);
		// A new message, because an edit pings nobody and the choice was only shown to the robber.
		await interaction.followUp(answer);
		await interaction.deleteReply().catch(() => undefined);
	},
});
