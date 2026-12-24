import { defineCommand } from "@core/command";
import { UserFacingError } from "@core/errors";
import { card, reply, withoutPings } from "@lib/discord";
import { escapeMarkdown } from "@lib/format";
import { permissionCount, permissionSections } from "@lib/info";

export default defineCommand({
	name: "permissions",
	description: "Lists the permissions a member has in this server.",
	category: "info",
	private: true,
	guildOnly: true,
	options: [{ name: "user", description: "The member to inspect. Defaults to you.", type: "user" }],

	async run(interaction) {
		const target = interaction.options.getUser("user") ?? interaction.user;
		const member = interaction.guild ? await interaction.guild.members.fetch(target.id).catch(() => null) : null;
		if (!member) throw new UserFacingError("That member is not in this server.");

		await reply(
			interaction,
			withoutPings(
				card({
					category: "info",
					icon: "shield",
					title: `What ${escapeMarkdown(member.displayName)} can do`,
					headline: [permissionCount(member.permissions)],
					thumbnail: { url: target.displayAvatarURL(), description: `${target.username}'s avatar` },
					sections: permissionSections(member.permissions, { missing: true }),
					hint: "Across the whole server. A channel can allow more or less.",
				}),
			),
		);
	},
});
