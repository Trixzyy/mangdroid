import { defineButton } from "@core/button";
import { CLOSE_ACCOUNT_ID, closeAccountAnswer, closeOwnAccount } from "@lib/economy";

export default defineButton({
	id: CLOSE_ACCOUNT_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (interaction.guildId === null || !interaction.isButton()) return;

		if (context.action === "yes") await closeOwnAccount(interaction.guildId, interaction.user.id);
		else if (context.action !== "cancel") return;

		await interaction.update(closeAccountAnswer(context.action === "yes"));
	},
});
