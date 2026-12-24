import { MessageFlags } from "discord.js";
import { defineButton } from "@core/button";
import { checkOpenControl, refusalText } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { getLottery } from "@database/repositories/lotteryRepository";
import { successEmbed } from "@lib/discord";
import { buyTickets, LOTTERY_BUNDLES, LOTTERY_ID, lotteryCard } from "@lib/economy";

export default defineButton({
	id: LOTTERY_ID,

	async run(interaction, context) {
		const { guildId, user } = interaction;
		if (guildId === null || !interaction.isButton() || context.action !== "buy") return;

		const refused = await checkOpenControl(context.client, { userId: user.id, guildId }, "lottery");
		if (refused !== null) throw new UserFacingError(refusalText(refused));

		const [shownFee, viewerId = user.id, count] = context.args;
		const tickets = LOTTERY_BUNDLES.find((bundle) => String(bundle) === count) ?? 1;
		const bought = await buyTickets(guildId, user, tickets, Number(shownFee));

		const lottery = await getLottery(guildId);
		if (lottery === null) await interaction.deferUpdate();
		else await interaction.update(lotteryCard(lottery, viewerId));
		await interaction.followUp({ embeds: [successEmbed(bought)], flags: MessageFlags.Ephemeral });
	},
});
