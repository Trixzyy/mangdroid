import { PermissionFlagsBits } from "discord.js";
import { defineCommand, inGuild } from "@core/command";
import { reply } from "@lib/discord";
import { readStaffOverview, STAFF_COMMAND, staffPanel } from "@lib/staff";

export default defineCommand({
	name: STAFF_COMMAND,
	description: "Lets staff roles moderate through the bot without Discord's own moderation permissions.",
	category: "moderation",
	private: true,
	aliases: ["staff-levels"],
	guildOnly: true,
	permissions: [PermissionFlagsBits.Administrator],

	async run(interaction) {
		await reply(interaction, staffPanel(await readStaffOverview(inGuild(interaction)), interaction.user.id));
	},
});
