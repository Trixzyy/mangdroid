import { PermissionFlagsBits } from "discord.js";
import { inGuild, type Subcommand, textChannelOption } from "@core/command";
import { UserFacingError } from "@core/errors";
import { readerLanguage } from "@core/language";
import { reply, requirePostable, successEmbed } from "@lib/discord";
import { postBotStats, removeBotStats } from "@lib/info";

const botStatsChannel: Subcommand = {
	name: "stats-channel",
	description: "Keeps a message with the bot's statistics up to date in a channel.",
	aliases: ["bot-stats-channel"],
	permissions: [PermissionFlagsBits.ManageGuild],
	options: [
		{
			name: "action",
			description: "Post the message, or stop posting it.",
			type: "string",
			required: true,
			choices: [
				{ name: "set", value: "set" },
				{ name: "remove", value: "remove" },
			],
		},
		{ name: "channel", description: "The channel to post in, for set.", type: "channel" },
	],

	async run(interaction, client) {
		const guild = inGuild(interaction);

		if (interaction.options.getString("action", true) === "remove") {
			if (!(await removeBotStats(client, guild.id))) {
				throw new UserFacingError("There is no statistics message configured here.");
			}
			await reply(interaction, { embeds: [successEmbed("The statistics message has been removed.")] });
			return;
		}

		const channel = textChannelOption(interaction, "channel");
		if (channel === null) throw new UserFacingError("Pick the `channel` the statistics should go in.");
		requirePostable(channel, readerLanguage(interaction), [PermissionFlagsBits.EmbedLinks]);

		await postBotStats(client, guild, channel.id, interaction.user.id);
		await reply(interaction, { embeds: [successEmbed(`Bot statistics will now be posted in ${channel}.`)] });
	},
};

export default botStatsChannel;
