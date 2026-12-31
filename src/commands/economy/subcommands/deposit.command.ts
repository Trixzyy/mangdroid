import { strings } from "@config/strings";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { deposit, lookAtAccount } from "@database/repositories/economyRepository";
import { groupsOf, reply, successEmbed } from "@lib/discord";
import { amountPanel, firstStepsNote } from "@lib/economy";
import { formatMesos, resolveAmount } from "@lib/format";

export default defineCommand({
	name: "deposit",
	description: "Moves money from your wallet into the bank.",
	category: "economy",
	private: true,
	aliases: ["dep"],
	guildOnly: true,
	options: [{ name: "amount", description: "An amount, or `all`. Leave blank to pick from buttons.", type: "string" }],

	async run(interaction) {
		const guild = inGuild(interaction);
		const account = await lookAtAccount(guild.id, interaction.user.id);
		const typed = interaction.options.getString("amount");

		if (typed === null) {
			await reply(interaction, amountPanel("dep", account, interaction.user.id));
			return;
		}

		const amount = resolveAmount(typed, account.wallet);

		const updated = await deposit(guild.id, interaction.user.id, amount);
		if (!updated) throw new UserFacingError(strings.economy.insufficientWallet(amount - account.wallet));

		await reply(interaction, {
			embeds: [
				successEmbed(
					groupsOf(
						`Deposited ${formatMesos(amount, { bold: true })}.\nWallet: ${formatMesos(updated.wallet, { bold: true })} • Bank: ${formatMesos(updated.bank, { bold: true })}`,
						await firstStepsNote(guild.id, interaction.user.id),
					),
				),
			],
		});
	},
});
