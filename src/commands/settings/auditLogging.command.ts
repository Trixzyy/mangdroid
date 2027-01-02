import { PermissionFlagsBits } from "discord.js";
import { defineCommand, inGuild } from "@core/command";
import { reply } from "@lib/discord";
import { auditPanel, auditViewFor, readAuditLogOverview } from "@lib/moderation";

export default defineCommand({
	name: "audit-logging",
	description: "Chooses which server events get logged, and where.",
	category: "settings",
	private: true,
	aliases: ["auditlog", "logging"],
	guildOnly: true,
	permissions: [PermissionFlagsBits.ManageGuild],
	botPermissions: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks],

	async run(interaction, client) {
		const guild = inGuild(interaction);

		await reply(interaction, auditPanel(await readAuditLogOverview(guild), await auditViewFor(client, interaction)));
	},
});
