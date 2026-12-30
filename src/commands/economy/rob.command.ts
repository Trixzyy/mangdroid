import { defineCommand, inGuild } from "@core/command";
import { reply, withoutPings } from "@lib/discord";
import { openRobbery } from "@lib/economy";

export default defineCommand({
	name: "rob",
	description: "Tries to rob another member's wallet.",
	category: "economy",
	guildOnly: true,
	private: true,
	options: [{ name: "user", description: "Who to rob.", type: "user", required: true }],

	async run(interaction) {
		const guild = inGuild(interaction);
		const target = interaction.options.getUser("user", true);
		await reply(interaction, withoutPings(await openRobbery({ guildId: guild.id, robber: interaction.user, target })));
	},
});
