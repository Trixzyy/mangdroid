import { PermissionFlagsBits } from "discord.js";
import { defineCommand, inGuild, textChannelOption } from "@core/command";
import { UserFacingError } from "@core/errors";
import { readerLanguage } from "@core/language";
import { type LotteryFrequency } from "@database/models/lottery.schema";
import {
	deleteLottery,
	freezeLottery,
	getLottery,
	intervalFor,
	saveLottery,
} from "@database/repositories/lotteryRepository";
import { reply, requirePostable, successEmbed } from "@lib/discord";
import { buyTickets, lotteryCard, lotteryRefusal, NO_LOTTERY, readLottery } from "@lib/economy";
import { discordTime } from "@lib/format";
import { recordsSettings } from "@lib/settings";
import { LOTTERY_LIMITS } from "@testify/shared";

const FREQUENCIES: LotteryFrequency[] = ["hourly", "daily", "weekly"];

export default recordsSettings(
	["lottery.update"],
	defineCommand({
		name: "lottery",
		description: "Runs and enters the server lottery.",
		category: "economy",
		guildOnly: true,
		prefixDefault: "info",
		subcommands: [
			{
				name: "info",
				description: "Show the current lottery.",
				async run(interaction) {
					const guild = inGuild(interaction);
					const lottery = await getLottery(guild.id);
					if (!lottery) throw new UserFacingError(NO_LOTTERY);

					await reply(interaction, lotteryCard(lottery, interaction.user.id));
				},
			},
			{
				name: "enter",
				private: true,
				description: "Buy lottery tickets.",
				options: [{ name: "tickets", description: "How many tickets to buy.", type: "integer", min: 1, max: 100 }],
				async run(interaction) {
					const guild = inGuild(interaction);
					const bought = await buyTickets(guild.id, interaction.user, interaction.options.getInteger("tickets") ?? 1);
					await reply(interaction, { embeds: [successEmbed(bought)] });
				},
			},
			{
				name: "setup",
				private: true,
				permissions: [PermissionFlagsBits.ManageGuild],
				description: "Create or reconfigure the lottery.",
				options: [
					{
						name: "entry-fee",
						description: "Cost of one ticket.",
						type: "integer",
						required: true,
						min: LOTTERY_LIMITS.minEntryFee,
						max: LOTTERY_LIMITS.maxEntryFee,
					},
					{ name: "channel", description: "Where draws are announced.", type: "channel", required: true },
					{
						name: "frequency",
						description: "How often the draw runs.",
						type: "string",
						choices: FREQUENCIES.map((frequency) => ({ name: frequency, value: frequency })),
					},
					{
						name: "winners",
						description: "How many winners per draw.",
						type: "integer",
						min: LOTTERY_LIMITS.minWinners,
						max: LOTTERY_LIMITS.maxWinners,
					},
					{
						name: "base-pool",
						description: "Prize money seeded into every round.",
						type: "integer",
						min: LOTTERY_LIMITS.minBasePool,
						max: LOTTERY_LIMITS.maxBasePool,
					},
				],
				async run(interaction) {
					const guild = inGuild(interaction);
					const channel = textChannelOption(interaction, "channel");
					if (!channel?.isTextBased() || !channel.isSendable()) {
						throw new UserFacingError("Pick a text channel I can post the results in.");
					}
					requirePostable(channel, readerLanguage(interaction), [PermissionFlagsBits.EmbedLinks]);

					const typed = interaction.options.getString("frequency");
					const frequency = FREQUENCIES.find((one) => one === typed) ?? "weekly";
					const basePrizePool = interaction.options.getInteger("base-pool") ?? 0;
					const isAdmin = interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) === true;
					const refusal = lotteryRefusal(await readLottery(guild.id), { basePrizePool, frequency }, isAdmin);
					if (refusal !== null) throw new UserFacingError(refusal);

					await saveLottery(guild.id, {
						isActive: true,
						isFrozen: false,
						entryFee: interaction.options.getInteger("entry-fee", true),
						maxWinners: interaction.options.getInteger("winners") ?? 1,
						frequency,
						basePrizePool,
						nextDrawTime: new Date(Date.now() + intervalFor(frequency)),
						announcementChannelId: channel.id,
						lastModifiedBy: interaction.user.id,
					});

					await reply(interaction, {
						embeds: [
							successEmbed(
								`The lottery is running. It draws ${frequency} in ${channel.toString()}, and the first draw is ${discordTime(Date.now() + intervalFor(frequency), "R")}. Members join with \`/lottery enter\`.`,
							),
						],
					});
				},
			},
			{
				name: "freeze",
				private: true,
				permissions: [PermissionFlagsBits.ManageGuild],
				description: "Pause or resume the lottery.",
				options: [{ name: "frozen", description: "Whether the lottery is frozen.", type: "boolean", required: true }],
				async run(interaction) {
					const guild = inGuild(interaction);
					const frozen = interaction.options.getBoolean("frozen", true);
					if (!(await freezeLottery(guild.id, frozen, interaction.user.id))) throw new UserFacingError(NO_LOTTERY);

					await reply(interaction, {
						embeds: [successEmbed(frozen ? "The lottery is frozen." : "The lottery is running again.")],
					});
				},
			},
			{
				name: "delete",
				private: true,
				permissions: [PermissionFlagsBits.ManageGuild],
				description: "Remove the lottery entirely.",
				async run(interaction) {
					const guild = inGuild(interaction);
					const removed = await deleteLottery(guild.id);
					if (!removed) throw new UserFacingError(NO_LOTTERY);

					await reply(interaction, { embeds: [successEmbed("The lottery has been deleted.")] });
				},
			},
		],
	}),
);
