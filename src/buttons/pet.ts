import { defineButton } from "@core/button";
import { feedPet, openTrips, PET_PANEL_ID, readPetCard, sendPet, walkPet } from "@lib/economy";

export default defineButton({
	id: PET_PANEL_ID,
	ownerOnly: true,

	async run(interaction, { action, args }) {
		if (interaction.guildId === null || !interaction.isButton()) return;
		const { guildId, user } = interaction;
		const cardAfter = async (note?: string): Promise<void> => {
			await interaction.update(await readPetCard(guildId, user.id, note));
		};

		if (action === "feed") return cardAfter(await feedPet(guildId, user.id));
		if (action === "walk") return cardAfter(await walkPet(guildId, user.id));
		if (action === "go") return cardAfter(await sendPet(guildId, user.id, args[0] ?? ""));
		if (action === "view") return cardAfter();
		if (action === "trip") await interaction.update(await openTrips(guildId, user.id));
	},
});
