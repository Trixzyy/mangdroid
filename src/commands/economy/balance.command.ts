import { strings } from "@config/strings";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { lookAtAccount } from "@database/repositories/economyRepository";
import { reply } from "@lib/discord";
import { balancePanel, dailyReadyIn, newOpeningTitles } from "@lib/economy";

export default defineCommand({
	name: "balance",
	description: "Shows a wallet and bank balance.",
	category: "economy",
	private: true,
	aliases: ["bal", "money"],
	guildOnly: true,
	options: [{ name: "user", description: "Whose balance to check. Defaults to you.", type: "user" }],

	async run(interaction) {
		const guild = inGuild(interaction);
		const target = interaction.options.getUser("user") ?? interaction.user;

		if (target.bot) throw new UserFacingError(strings.economy.botTarget);

		const account = await lookAtAccount(guild.id, target.id);

		await reply(
			interaction,
			balancePanel(
				{
					wallet: account.wallet,
					bank: account.bank,
					username: target.username,
					avatarUrl: target.displayAvatarURL(),
					own: target.id === interaction.user.id,
					opened: account.opened,
					openingTitles: account.openingTitles ?? newOpeningTitles(account),
					dailyReady: await dailyReadyIn(guild.id, account.lastDaily),
				},
				interaction.user.id,
			),
		);
	},
});
