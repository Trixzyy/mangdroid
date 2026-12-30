import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { lookAtAccount } from "@database/repositories/economyRepository";
import { reply } from "@lib/discord";
import { balancePanel, claimDaily, dailyReadyIn, newOpeningTitles } from "@lib/economy";

export default defineCommand({
	name: "daily",
	description: "Claims your daily reward.",
	category: "economy",
	private: true,
	guildOnly: true,

	async run(interaction) {
		const guild = inGuild(interaction);
		const result = await claimDaily(guild.id, interaction.user.id);
		if (!result.claimed) throw new UserFacingError(result.message);

		const account = await lookAtAccount(guild.id, interaction.user.id);
		await reply(
			interaction,
			balancePanel(
				{
					wallet: account.wallet,
					bank: account.bank,
					username: interaction.user.username,
					avatarUrl: interaction.user.displayAvatarURL(),
					own: true,
					openingTitles: newOpeningTitles(account),
					dailyReady: await dailyReadyIn(guild.id, account.lastDaily),
					note: result.message,
				},
				interaction.user.id,
			),
		);
	},
});
