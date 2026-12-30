import { randomInt } from "node:crypto";
import { defineButton } from "@core/button";
import { lookAtAccount } from "@database/repositories/economyRepository";
import {
	announceContract,
	announceGoal,
	BALANCE_PANEL_ID,
	balancePanel,
	dailyReadyIn,
	INVENTORY_PANEL_ID,
	inventoryScreen,
	shopBalances,
	shopScreen,
	useItem,
} from "@lib/economy";

export default defineButton({
	id: INVENTORY_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (interaction.guild === null) return;
		if (!interaction.isButton()) return;

		const guildId = interaction.guild.id;
		const userId = interaction.user.id;
		const username = interaction.user.username;

		switch (context.action) {
			case "use": {
				const [itemId = "", rawPage = "0"] = context.args;
				const { note, news, title } = await useItem(guildId, userId, itemId, () => randomInt(1_000_000) / 1_000_000);
				const updated = await lookAtAccount(guildId, userId);

				await interaction.update(
					inventoryScreen(updated, username, userId, Number.parseInt(rawPage, 10) || 0, note, true, title),
				);
				await announceGoal(context.client, interaction.channel, news?.goalReached);
				await announceContract(context.client, interaction.channel, news?.contract);
				return;
			}

			case "page": {
				const [rawPage = "0"] = context.args;
				const account = await lookAtAccount(guildId, userId);

				await interaction.update(inventoryScreen(account, username, userId, Number.parseInt(rawPage, 10) || 0));
				return;
			}

			case "shop": {
				const account = await lookAtAccount(guildId, userId);
				await interaction.update(
					shopScreen({ section: "items" }, await shopBalances(interaction.guild, userId, account), userId),
				);
				return;
			}

			case "bal": {
				const account = await lookAtAccount(guildId, userId);
				await interaction.update(
					balancePanel(
						{
							wallet: account.wallet,
							bank: account.bank,
							username,
							avatarUrl: interaction.user.displayAvatarURL(),
							own: true,
							opened: account.opened,
							dailyReady: await dailyReadyIn(guildId, account.lastDaily),
						},
						userId,
					),
				);
				return;
			}

			default:
				return;
		}
	},
});

export { BALANCE_PANEL_ID };
