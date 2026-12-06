import { PermissionFlagsBits } from "discord.js";
import { defineCommand, inGuild } from "@core/command";
import { reply } from "@lib/discord";
import { readWordFilterSettings, WORD_FILTER_COMMAND, wordFilterPanel } from "@lib/wordFilter";

export default defineCommand({
	name: WORD_FILTER_COMMAND,
	description: "Sets up the word filter: slurs, profanity and your own words, each with what happens.",
	category: "moderation",
	guildOnly: true,
	private: true,
	permissions: [PermissionFlagsBits.ManageGuild, PermissionFlagsBits.ModerateMembers],
	async run(interaction) {
		const guild = inGuild(interaction);

		await reply(interaction, wordFilterPanel(await readWordFilterSettings(guild), interaction.user.id));
	},
});
