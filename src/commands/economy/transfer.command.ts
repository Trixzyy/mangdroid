import { ECONOMY } from "@config/constants";
import { strings } from "@config/strings";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { lookAtAccount, transfer } from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { reply, successEmbed } from "@lib/discord";
import { dailySend } from "@lib/economy";
import { discordTime, formatMesos, resolveAmount } from "@lib/format";

export default defineCommand({
	name: "transfer",
	description: "Sends money from your wallet to someone else.",
	category: "economy",
	guildOnly: true,
	cooldown: 5_000,
	options: [
		{ name: "user", description: "Who to pay.", type: "user", required: true },
		{ name: "amount", description: "An amount, or `all`.", type: "string", required: true },
	],

	async run(interaction) {
		const guild = inGuild(interaction);
		const target = interaction.options.getUser("user", true);

		if (target.id === interaction.user.id) throw new UserFacingError(strings.economy.selfTarget);
		if (target.bot) throw new UserFacingError(strings.economy.botTarget);
		if ((await guild.members.fetch(target.id).catch(() => null)) === null) {
			throw new UserFacingError(strings.economy.notHere);
		}

		const account = await lookAtAccount(guild.id, interaction.user.id);
		const amount = resolveAmount(interaction.options.getString("amount", true), account.wallet);
		if (amount < ECONOMY.transferMin) throw new UserFacingError(strings.economy.amountPositive);

		if (amount > account.wallet) throw new UserFacingError(strings.economy.insufficientWallet(amount - account.wallet));

		const daily = dailySend(account, (await getTuning(guild.id)).newAccountSend);
		if (daily !== null && amount > daily.left) {
			const oldEnough = discordTime(account.createdAt.getTime() + ECONOMY.newAccountMs, "R");
			throw new UserFacingError(
				`Your account is new, so it can send ${formatMesos(daily.limit)} a day, and ${formatMesos(daily.left)} of that is left today. The limit goes ${oldEnough}.`,
			);
		}

		const moved = await transfer(guild.id, interaction.user.id, target.id, amount, daily ?? undefined);
		if (!moved) throw new UserFacingError("Your wallet changed while I was sending that, so nothing moved. Try again.");

		await reply(interaction, { embeds: [successEmbed(`Sent ${formatMesos(amount, { bold: true })} to ${target}.`)] });
	},
});
