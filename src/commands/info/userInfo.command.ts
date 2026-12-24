import { defineCommand } from "@core/command";
import { reply } from "@lib/discord";
import { avatarEmbed, userInfoControls, userInfoEmbed } from "@lib/info";

/** What `/avatar` could be typed as, which still opens on the picture. */
const AVATAR_NAMES = ["avatar", "av", "pfp"];

export default defineCommand({
	name: "user-info",
	description: "Shows information about a user, with their avatar and banner.",
	category: "info",
	private: true,
	aliases: ["whois", "ui", ...AVATAR_NAMES],
	options: [{ name: "user", description: "The user to look up. Defaults to you.", type: "user" }],

	async run(interaction) {
		const target = interaction.options.getUser("user") ?? interaction.user;

		if (interaction.typedAs !== undefined && AVATAR_NAMES.includes(interaction.typedAs)) {
			await reply(interaction, {
				embeds: [avatarEmbed(target)],
				components: [userInfoControls("avatar", target.id, interaction.user.id)],
			});
			return;
		}

		const member = interaction.guild ? await interaction.guild.members.fetch(target.id).catch(() => null) : null;
		await reply(interaction, {
			embeds: [userInfoEmbed(target, member)],
			components: [userInfoControls("info", target.id, interaction.user.id)],
		});
	},
});
