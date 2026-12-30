import { defineCommand, inGuild } from "@core/command";
import { lookAtAccount } from "@database/repositories/economyRepository";
import { reply } from "@lib/discord";
import { sectionFor, SHOP_PARTS, SHOP_SECTIONS, shopBalances, shopScreen } from "@lib/economy";

export default defineCommand({
	name: "shop",
	description: "Browses and buys from the shop.",
	category: "economy",
	private: true,
	aliases: ["store", "buy"],
	guildOnly: true,
	options: [
		{
			name: "section",
			description: "Jump straight to a part of the shop.",
			type: "string",
			choices: SHOP_PARTS.map((part) => ({ name: part, value: part })),
			alsoTyped: SHOP_SECTIONS,
		},
	],

	async run(interaction) {
		const guild = inGuild(interaction);
		const section = sectionFor(interaction.options.getString("section") ?? "home");
		const account = await lookAtAccount(guild.id, interaction.user.id);
		const balances = await shopBalances(guild, interaction.user.id, account);

		await reply(interaction, shopScreen({ section }, balances, interaction.user.id));
	},
});
