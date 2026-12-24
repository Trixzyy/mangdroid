import { ECONOMY } from "@config/constants";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { refundHeist, setHeistMessage } from "@database/repositories/heistRepository";
import { reply } from "@lib/discord";
import { beginHeist, heistForming, heistTimer, playHeist, viewOf } from "@lib/economy";
import { formatNumber } from "@lib/format";

const MIN_STAKE = 100;
const DEFAULT_STAKE = 500;

export default defineCommand({
	name: "heist",
	description: "Starts a group heist that other members can join.",
	category: "economy",
	guildOnly: true,
	options: [
		{
			name: "stake",
			description: `How much each member puts in, from ${formatNumber(MIN_STAKE)}. ${formatNumber(DEFAULT_STAKE)} unless you say.`,
			type: "integer",
			min: MIN_STAKE,
			max: 100_000,
		},
	],

	async run(interaction, client) {
		const guild = inGuild(interaction);
		const channelId = interaction.channel?.id;
		if (channelId === undefined) throw new UserFacingError("Start a heist in a channel of this server.");

		const record = await beginHeist({
			guildId: guild.id,
			channelId,
			leaderId: interaction.user.id,
			stake: interaction.options.getInteger("stake") ?? DEFAULT_STAKE,
		});

		try {
			await reply(interaction, { ...heistForming(viewOf(record)), allowedMentions: { parse: [] } });
		} catch (error) {
			// Nobody can join a heist that was never shown, and it would hold the stake and the server's only place.
			await refundHeist(guild.id);
			throw error;
		}
		await setHeistMessage(guild.id, (await interaction.fetchReply()).id);

		client.timers.after(heistTimer(guild.id), ECONOMY.heistJoinWindowMs, () => playHeist(client, guild.id));
	},
});
