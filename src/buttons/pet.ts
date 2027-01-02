import { MessageFlags } from "discord.js";
import { defineButton } from "@core/button";
import {
	feedPet,
	openTrips,
	PET_PANEL_ID,
	readPetCard,
	readPetOffer,
	sendPet,
	takePetOffer,
	walkPet,
} from "@lib/economy";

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
		if (action === "offer") {
			const [petId = "", receipt = ""] = args;
			await interaction.reply({
				...(await readPetOffer(guildId, user.id, petId, receipt)),
				flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
			});
			return;
		}
		if (action === "swap") {
			const [petId = "", receipt = "", over = ""] = args;
			await interaction.update(await takePetOffer(guildId, user.id, petId, receipt, over));
			return;
		}
		if (action === "trip") await interaction.update(await openTrips(guildId, user.id));
	},
});
