import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { giveUpPet, lookAtAccount, updatePet } from "@database/repositories/economyRepository";
import { reply, successEmbed } from "@lib/discord";
import {
	feedPet,
	findPet,
	isPetRarity,
	NO_PET,
	PET_GONE,
	PET_RARITIES,
	petLook,
	readPetCard,
	shopBalances,
	shopScreen,
	tripPet,
	walkPet,
} from "@lib/economy";
import { formatMesos } from "@lib/format";

export default defineCommand({
	name: "pet",
	description: "Looks after your pet. Adopt one from the shop.",
	category: "economy",
	guildOnly: true,
	prefixDefault: "view",
	subcommands: [
		{
			name: "shop",
			private: true,
			description: "Browse the pets for sale.",
			options: [
				{
					name: "rarity",
					description: "Which tier to browse.",
					type: "string",
					choices: PET_RARITIES.map((rarity) => ({ name: rarity, value: rarity })),
				},
			],
			async run(interaction) {
				const guild = inGuild(interaction);
				const rarity = interaction.options.getString("rarity") ?? "common";
				const account = await lookAtAccount(guild.id, interaction.user.id);

				await reply(
					interaction,
					shopScreen(
						{ section: "pets", ...(isPetRarity(rarity) ? { rarity } : {}) },
						await shopBalances(guild, interaction.user.id, account),
						interaction.user.id,
					),
				);
			},
		},
		{
			name: "rename",
			private: true,
			description: "Give your pet a name of your own.",
			options: [{ name: "name", description: "What to call it.", type: "string", required: true, maxLength: 32 }],
			async run(interaction) {
				const guild = inGuild(interaction);
				const account = await lookAtAccount(guild.id, interaction.user.id);
				const pet = account.pet;
				if (!pet?.petId) throw new UserFacingError(NO_PET);

				const name = interaction.options.getString("name", true).trim();
				if (name.length === 0) throw new UserFacingError("Give it an actual name.");

				if (!(await updatePet(guild.id, interaction.user.id, pet.petId, { name }))) throw new UserFacingError(PET_GONE);
				await reply(interaction, { embeds: [successEmbed(`${petLook(pet).emoji} is now called **${name}**.`)] });
			},
		},
		{
			name: "rehome",
			private: true,
			description: "Rehome your pet for half of what you paid.",
			aliases: ["rehome"],
			async run(interaction) {
				const guild = inGuild(interaction);
				const account = await lookAtAccount(guild.id, interaction.user.id);
				const pet = account.pet;
				if (!pet?.petId) throw new UserFacingError("You do not have a pet to rehome.");

				const species = findPet(pet.petId);
				const refund = Math.floor((species?.price ?? 0) / 2);

				if (!(await giveUpPet(guild.id, interaction.user.id, pet.petId, refund))) {
					throw new UserFacingError(PET_GONE);
				}

				await reply(interaction, {
					embeds: [
						successEmbed(
							`${petLook(pet).emoji} **${petLook(pet).name}** has found a new home. You received ${formatMesos(refund, { bold: true })}.`,
						),
					],
				});
			},
		},
		{
			name: "view",
			description: "Check on your pet and see what it does for you.",
			async run(interaction) {
				const guild = inGuild(interaction);
				await reply(interaction, await readPetCard(guild.id, interaction.user.id));
			},
		},
		{
			name: "feed",
			private: true,
			description: "Feed your pet.",
			async run(interaction) {
				const guild = inGuild(interaction);
				await reply(interaction, { embeds: [successEmbed(await feedPet(guild.id, interaction.user.id))] });
			},
		},
		{
			name: "walk",
			private: true,
			description: "Take your pet out and cheer it up.",
			async run(interaction) {
				const guild = inGuild(interaction);
				await reply(interaction, { embeds: [successEmbed(await walkPet(guild.id, interaction.user.id))] });
			},
		},
		{
			name: "trip",
			private: true,
			description: "Send your pet on a trip, or see what it brought back.",
			async run(interaction) {
				const guild = inGuild(interaction);
				await reply(interaction, { embeds: [successEmbed(await tripPet(guild.id, interaction.user.id))] });
			},
		},
	],
});
