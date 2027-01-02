import { PermissionFlagsBits } from "discord.js";
import { strings } from "@config/strings";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { adjustBank, adjustWallet } from "@database/repositories/economyRepository";
import { addXp } from "@database/repositories/levelRepository";
import { embed, reply, successEmbed } from "@lib/discord";
import {
	giftFrom,
	giftLabel,
	giftNamed,
	giftSuggestions,
	giftValue,
	giftWords,
	giveByHand,
	petOfferRow,
	wearGiftRow,
} from "@lib/economy";
import { formatMesos, formatNumber } from "@lib/format";
import { recordStaffChange } from "@lib/settings";

/** Everything but money, which `/give currency` does. */
const KINDS = ["title", "colour", "pet", "item"] as const;

export default defineCommand({
	name: "give",
	description: "Gives a member money, XP, or a title, colour, pet or item.",
	category: "economy",
	guildOnly: true,
	permissions: [PermissionFlagsBits.Administrator],
	subcommands: [
		{
			name: "currency",
			description: "Add money to a member's balance.",
			options: [
				{ name: "user", description: "Who to give money to.", type: "user", required: true },
				{ name: "amount", description: "How much to give.", type: "integer", required: true, min: 1 },
				{
					name: "destination",
					description: "Wallet or bank.",
					type: "string",
					choices: [
						{ name: "wallet", value: "wallet" },
						{ name: "bank", value: "bank" },
					],
				},
			],
			async run(interaction) {
				const guild = inGuild(interaction);
				const target = interaction.options.getUser("user", true);
				const amount = interaction.options.getInteger("amount", true);

				if (target.bot) throw new UserFacingError(strings.economy.botTarget);
				if (amount <= 0) throw new UserFacingError(strings.economy.amountPositive);

				const destination = interaction.options.getString("destination") ?? "wallet";
				const updated =
					destination === "bank"
						? await adjustBank(guild.id, target.id, amount, "staff-added")
						: await adjustWallet(guild.id, target.id, amount, "staff-added");
				await recordStaffChange(guild, interaction.user, {
					action: "member.money",
					summary: `Added ${formatNumber(amount)} to ${target.username}'s ${destination}`,
				});

				await reply(interaction, {
					embeds: [
						successEmbed(
							`Gave ${formatMesos(amount, { bold: true })} to ${target}'s ${destination}.\nNew balance: ${formatMesos(updated.wallet + updated.bank, { bold: true })}.`,
						),
					],
				});
			},
		},
		{
			name: "prize",
			description: "Give a member a title, a colour, a pet or an item from the economy.",
			options: [
				{ name: "user", description: "Who to give it to.", type: "user", required: true },
				{
					name: "prize",
					description: "Start typing to find it. A number in front gives that many of an item.",
					type: "string",
					required: true,
					autocomplete: true,
				},
			],
			async run(interaction) {
				const guild = inGuild(interaction);
				const target = interaction.options.getUser("user", true);
				if (target.bot) throw new UserFacingError(strings.economy.botTarget);

				const typed = interaction.options.getString("prize", true);
				const gift = giftFrom(typed) ?? giftNamed(typed, KINDS);
				if (gift === null) throw new UserFacingError("Pick what to give from the list that appears as you type.");

				const waits = (await giveByHand(guild.id, target.id, gift, { canOffer: true })) === "waiting";
				await recordStaffChange(guild, interaction.user, {
					action: "member.gift",
					summary: `${waits ? "Offered" : "Gave"} ${target.username} ${giftLabel(gift)}`,
				});
				if (waits) {
					await reply(interaction, {
						content: `<@${target.id}>`,
						embeds: [
							embed({
								category: "economy",
								icon: "gift",
								title: "A pet is waiting for you",
								description: `${giftWords(gift)} is yours, but you already have one. Press **Collect** to swap them, or keep the one you have.`,
							}),
						],
						components: [petOfferRow(gift.id, target.id)],
						allowedMentions: { parse: [], users: [target.id] },
					});
					return;
				}
				await reply(interaction, {
					embeds: [successEmbed(`Gave ${giftWords(gift)} to ${target}.`)],
					components: wearGiftRow(gift, target.id),
				});
			},
		},
		{
			name: "xp",
			description: "Add XP to a member.",
			options: [
				{ name: "user", description: "Who to give XP to.", type: "user", required: true },
				{ name: "amount", description: "How much XP to give.", type: "integer", required: true, min: 1 },
			],
			async run(interaction) {
				const guild = inGuild(interaction);
				const target = interaction.options.getUser("user", true);
				const amount = interaction.options.getInteger("amount", true);

				if (target.bot) throw new UserFacingError(strings.economy.botTarget);

				const updated = await addXp(guild.id, target.id, amount);
				await recordStaffChange(guild, interaction.user, {
					action: "member.level",
					summary: `Gave ${target.username} ${formatNumber(amount)} XP`,
				});
				await reply(interaction, {
					embeds: [
						successEmbed(`Gave **${formatNumber(amount)}** XP to ${target}. They are now level **${updated.level}**.`),
					],
				});
			},
		},
	],

	async autocomplete(interaction, client) {
		const gifts = client.featuresOff.has("economy") ? [] : giftSuggestions(interaction.options.getFocused(), KINDS);
		await interaction.respond(gifts.slice(0, 25).map((gift) => ({ name: giftLabel(gift), value: giftValue(gift) })));
	},
});
