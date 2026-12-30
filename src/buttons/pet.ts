import { defineButton } from "@core/button";
import { feedPet, PET_PANEL_ID, readPetCard, tripPet, walkPet } from "@lib/economy";

const ACTIONS = { feed: feedPet, walk: walkPet, trip: tripPet };

export default defineButton({
	id: PET_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (interaction.guildId === null || !interaction.isButton()) return;
		const { action } = context;
		if (action !== "feed" && action !== "walk" && action !== "trip") return;

		const { guildId, user } = interaction;
		const note = await ACTIONS[action](guildId, user.id);
		await interaction.update(await readPetCard(guildId, user.id, note));
	},
});
