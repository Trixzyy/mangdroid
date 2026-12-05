import { ButtonStyle } from "discord.js";
import { ECONOMY, ECONOMY_COOLDOWNS } from "@config/constants";
import { customId } from "@core/button";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { getOrCreateAccount } from "@database/repositories/economyRepository";
import { button, embed, reply, row } from "@lib/discord";
import { activeHeists, finishHeist, type HeistState } from "@lib/economy";
import { formatDuration, formatNumber } from "@lib/format";

export default defineCommand({
	name: "heist",
	description: "Starts a group heist that other members can join.",
	category: "economy",
	guildOnly: true,
	options: [
		{
			name: "stake",
			description: "How much each member puts in (min 100).",
			type: "integer",
			min: 100,
			max: 100_000,
		},
	],

	async run(interaction, client) {
		const guild = inGuild(interaction);
		const account = await getOrCreateAccount(guild.id, interaction.user.id);
		const now = Date.now();

		if (account.lastHeist !== null) {
			const readyAt = account.lastHeist.getTime() + ECONOMY_COOLDOWNS.heist;
			if (now < readyAt) {
				throw new UserFacingError(`The heat has not died down. Try again in **${formatDuration(readyAt - now)}**.`);
			}
		}

		const heists = activeHeists();
		if (heists.has(guild.id)) throw new UserFacingError("A heist is already being organised in this server.");

		const stake = interaction.options.getInteger("stake") ?? 500;
		if (account.wallet < stake)
			throw new UserFacingError(`You need **${formatNumber(stake)}** in your wallet to start this.`);

		const state: HeistState = {
			guildId: guild.id,
			leaderId: interaction.user.id,
			stake,
			participants: new Set([interaction.user.id]),
			startedAt: now,
			messageId: null,
		};
		heists.set(guild.id, state);

		await reply(interaction, {
			embeds: [
				embed({
					category: "economy",
					title: "\u{1f3ad} Heist forming",
					description: [
						`${interaction.user} is putting a crew together.`,
						"",
						`**Stake:** ${formatNumber(stake)} each`,
						`**Crew:** ${state.participants.size} / ${ECONOMY.heistMaxPlayers}`,
						"",
						`Joining closes in ${formatDuration(ECONOMY.heistJoinWindowMs)}.`,
					].join("\n"),
				}),
			],
			components: [
				row(
					button({
						id: customId("heist", "join", guild.id),
						label: "Join the crew",
						style: ButtonStyle.Success,
					}),
					button({
						id: customId("heist", "start", guild.id, interaction.user.id),
						label: "Start now",
						style: ButtonStyle.Primary,
					}),
				),
			],
		});

		const posted = await interaction.fetchReply();
		state.messageId = posted.id;

		client.timers.after(`heist:${guild.id}`, ECONOMY.heistJoinWindowMs, async () => {
			await finishHeist(client, guild.id, (payload) => interaction.followUp(payload));
		});
	},
});
