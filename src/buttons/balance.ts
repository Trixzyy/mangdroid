import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { lookAtAccount } from "@database/repositories/economyRepository";
import {
	amountPanel,
	BALANCE_PANEL_ID,
	balancePanel,
	claimDaily,
	dailyReadyIn,
	inventoryScreen,
	newOpeningTitles,
	shopBalances,
	shopScreen,
} from "@lib/economy";

export default defineButton({
	id: BALANCE_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (interaction.guild === null) return;
		if (!interaction.isButton()) return;

		const guildId = interaction.guild.id;
		const userId = interaction.user.id;
		const account = await lookAtAccount(guildId, userId);

		const ready = await dailyReadyIn(guildId, account.lastDaily);
		const view = (note?: string) => ({
			wallet: account.wallet,
			bank: account.bank,
			username: interaction.user.username,
			avatarUrl: interaction.user.displayAvatarURL(),
			own: true,
			opened: account.opened,
			openingTitles: account.openingTitles ?? newOpeningTitles(account),
			dailyReady: ready,
			...(note !== undefined ? { note } : {}),
		});

		switch (context.action) {
			case "daily": {
				const result = await claimDaily(guildId, userId);
				if (!result.claimed) throw new UserFacingError(result.message);
				const updated = await lookAtAccount(guildId, userId);

				await interaction.update(
					balancePanel(
						{
							wallet: updated.wallet,
							bank: updated.bank,
							username: interaction.user.username,
							avatarUrl: interaction.user.displayAvatarURL(),
							own: true,
							openingTitles: newOpeningTitles(updated),
							dailyReady: await dailyReadyIn(guildId, updated.lastDaily),
							note: result.message,
						},
						userId,
					),
				);
				return;
			}

			case "shop":
				await interaction.update(
					shopScreen(
						{ section: "home", from: "balance" },
						await shopBalances(interaction.guild, userId, account),
						userId,
					),
				);
				return;

			case "inv":
				await interaction.update(inventoryScreen(account, interaction.user.username, userId));
				return;

			case "refresh":
				await interaction.update(balancePanel(view(), userId));
				return;

			case "dep":
			case "wit":
				await interaction.update(amountPanel(context.action, account, userId, "balance"));
				return;

			default:
				return;
		}
	},
});
