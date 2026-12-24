import { defineButton } from "@core/button";
import { feedPet, PET_PANEL_ID, readPetCard, walkPet } from "@lib/economy";

export default defineButton({
	id: PET_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (interaction.guildId === null || !interaction.isButton()) return;
		if (context.action !== "feed" && context.action !== "walk") return;

		const { guildId, user } = interaction;
		const note = await (context.action === "feed" ? feedPet : walkPet)(guildId, user.id);
		await interaction.update(await readPetCard(guildId, user.id, note));
	},
});
