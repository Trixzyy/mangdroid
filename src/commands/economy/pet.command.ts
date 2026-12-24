import { QUESTS } from "@config/constants";
import { strings } from "@config/strings";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import {
	adjustWallet,
	debitWallet,
	emptySlot,
	lookAtAccount,
	updatePet,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { reply, successEmbed } from "@lib/discord";
import {
	balancesOf,
	findPet,
	isPetRarity,
	PET_RARITIES,
	petCard,
	petLook,
	petMeters,
	progressNote,
	recordProgress,
	shopScreen,
} from "@lib/economy";
import { formatMesos } from "@lib/format";

const GONE = "Your pet has just been rehomed, so nothing changed.";
const NO_PET = "You do not have a pet yet. Adopt one with `/pet shop`.";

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
						balancesOf(account),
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

				if (!(await updatePet(guild.id, interaction.user.id, pet.petId, { name }))) throw new UserFacingError(GONE);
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

				if (!(await emptySlot(guild.id, interaction.user.id, "pet", pet.petId))) throw new UserFacingError(GONE);
				if (refund > 0) await adjustWallet(guild.id, interaction.user.id, refund);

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
				const account = await lookAtAccount(guild.id, interaction.user.id);
				const pet = account.pet;
				if (!pet?.petId) throw new UserFacingError(NO_PET);

				const tuning = await getTuning(guild.id);
				await reply(interaction, { embeds: [petCard(pet, Date.now(), tuning.petStrength)] });
			},
		},
		{
			name: "feed",
			private: true,
			description: "Feed your pet.",
			async run(interaction) {
				const guild = inGuild(interaction);
				const account = await lookAtAccount(guild.id, interaction.user.id);
				const pet = account.pet;
				if (!pet?.petId) throw new UserFacingError(NO_PET);

				const species = findPet(pet.petId);
				const cost = species?.feedCost ?? 50;

				const paid = await debitWallet(guild.id, interaction.user.id, cost);
				if (!paid) throw new UserFacingError(strings.economy.insufficientWallet(cost - account.wallet));

				if (!(await updatePet(guild.id, interaction.user.id, pet.petId, { hunger: 100, lastFed: new Date() }))) {
					await adjustWallet(guild.id, interaction.user.id, cost);
					throw new UserFacingError(GONE);
				}

				const hungry = petMeters(pet).hunger < QUESTS.careBelow;
				const note = hungry ? progressNote(await recordProgress(guild.id, interaction.user.id, "feed")) : "";
				await reply(interaction, {
					embeds: [
						successEmbed(
							`You fed ${petLook(pet).emoji} **${petLook(pet).name}** for ${formatMesos(cost, { bold: true })}.` +
								(note === "" ? "" : `\n\n${note}`),
						),
					],
				});
			},
		},
		{
			name: "walk",
			private: true,
			description: "Take your pet out and cheer it up.",
			async run(interaction) {
				const guild = inGuild(interaction);
				const account = await lookAtAccount(guild.id, interaction.user.id);
				const pet = account.pet;
				if (!pet?.petId) throw new UserFacingError(NO_PET);

				const happiness = 100;

				if (!(await updatePet(guild.id, interaction.user.id, pet.petId, { happiness, lastWalked: new Date() }))) {
					throw new UserFacingError(GONE);
				}

				const bored = petMeters(pet).happiness < QUESTS.careBelow;
				const note = bored ? progressNote(await recordProgress(guild.id, interaction.user.id, "walk")) : "";
				await reply(interaction, {
					embeds: [
						successEmbed(
							`You took ${petLook(pet).emoji} **${petLook(pet).name}** out. Happiness is now **${String(happiness)}%**.` +
								(note === "" ? "" : `\n\n${note}`),
						),
					],
				});
			},
		},
	],
});
