import { PermissionFlagsBits } from "discord.js";
import { settingsOf, treasurePanel } from "@buttons/treasure";
import { TREASURE_DEFAULTS } from "@config/constants";
import { defineCommand, inGuild } from "@core/command";
import { icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { getTreasureConfig, saveTreasureConfig } from "@database/repositories/treasureRepository";
import { embed, groupsOf, reply, successEmbed } from "@lib/discord";
import { treasureRefusal } from "@lib/economy";
import { formatDuration, formatNumber } from "@lib/format";
import { recordsSettings } from "@lib/settings";

export default recordsSettings(
	["treasure.update"],
	defineCommand({
		name: "treasure",
		description: "Configures random money drops in chat.",
		category: "economy",
		private: true,
		guildOnly: true,
		permissions: [PermissionFlagsBits.ManageGuild],
		subcommands: [
			{
				name: "configure",
				description: "Set how treasure drops behave.",
				options: [
					{ name: "enabled", description: "Whether drops happen at all.", type: "boolean", required: true },
					{
						name: "min-messages",
						description: "Fewest messages between drops.",
						type: "integer",
						min: 5,
						max: 500,
					},
					{
						name: "max-messages",
						description: "Most messages between drops.",
						type: "integer",
						min: 5,
						max: 1000,
					},
					{ name: "min-amount", description: "Smallest drop.", type: "integer", min: 1, max: 100000 },
					{ name: "max-amount", description: "Largest drop.", type: "integer", min: 1, max: 100000 },
				],
				async run(interaction) {
					const guild = inGuild(interaction);
					const existing = await getTreasureConfig(guild.id);

					const minMessages =
						interaction.options.getInteger("min-messages") ?? existing?.minMessages ?? TREASURE_DEFAULTS.minMessages;
					const maxMessages =
						interaction.options.getInteger("max-messages") ?? existing?.maxMessages ?? TREASURE_DEFAULTS.maxMessages;
					const minAmount =
						interaction.options.getInteger("min-amount") ?? existing?.minAmount ?? TREASURE_DEFAULTS.minAmount;
					const maxAmount =
						interaction.options.getInteger("max-amount") ?? existing?.maxAmount ?? TREASURE_DEFAULTS.maxAmount;

					if (minMessages > maxMessages)
						throw new UserFacingError("The minimum message count cannot exceed the maximum.");
					if (minAmount > maxAmount) throw new UserFacingError("The minimum amount cannot exceed the maximum.");

					const before = settingsOf(existing);
					const refusal = treasureRefusal(
						before,
						{ ...before, minMessages, maxMessages, minAmount, maxAmount },
						interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) === true,
					);
					if (refusal !== null) throw new UserFacingError(refusal);

					await saveTreasureConfig(guild.id, {
						isEnabled: interaction.options.getBoolean("enabled", true),
						minMessages,
						maxMessages,
						minAmount,
						maxAmount,
						cooldownMs: existing?.cooldownMs ?? TREASURE_DEFAULTS.cooldownMs,
						lastModifiedBy: interaction.user.id,
					});

					await reply(interaction, { embeds: [successEmbed("Treasure drop settings saved.")] });
				},
			},
			{
				name: "status",
				description: "Show the current treasure settings.",
				async run(interaction) {
					const guild = inGuild(interaction);
					const config = await getTreasureConfig(guild.id);

					await reply(interaction, {
						embeds: [
							embed({
								category: "economy",
								title: "Treasure drops",
								icon: "gift",
								description:
									config === null
										? "Not set up yet. `/treasure configure` starts them."
										: groupsOf(
												config.isEnabled
													? `${icon("on")} Dropping **${formatNumber(config.minAmount)} to ${formatNumber(config.maxAmount)}** mesos`
													: `${icon("off")} Set up, but switched off`,
												`Every ${String(config.minMessages)} to ${String(config.maxMessages)} messages, at most once in ${formatDuration(config.cooldownMs)}`,
											),
							}),
						],
					});
				},
			},
		],

		async run(interaction) {
			const guild = inGuild(interaction);
			const config = await getTreasureConfig(guild.id);

			await reply(interaction, treasurePanel(settingsOf(config), config !== null));
		},
	}),
);
