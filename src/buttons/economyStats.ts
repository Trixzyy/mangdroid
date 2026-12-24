import { defineButton } from "@core/button";
import { readCooldowns, readStats, STATS_PANEL_ID } from "@lib/economy";

export default defineButton({
	id: STATS_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (interaction.guild === null || !interaction.isButton()) return;
		const { guild, user } = interaction;

		if (context.action === "stats") await interaction.update(await readStats(guild.id, user, user.id));
		if (context.action === "cooldowns") await interaction.update(await readCooldowns(guild.id, user.id));
	},
});
