import { defineCommand } from "@core/command";
import { UserFacingError } from "@core/errors";
import { reply } from "@lib/discord";
import { avatarEmbed, userInfoControls, userInfoEmbed, userPermissionsEmbed, type UserView } from "@lib/info";

/** What `/avatar` and `/permissions` could be typed as, which still open on that view. */
const OPENS_ON: Record<string, UserView> = {
	avatar: "avatar",
	av: "avatar",
	pfp: "avatar",
	permissions: "permissions",
	perms: "permissions",
};

export default defineCommand({
	name: "user-info",
	description: "Shows information about a user, with their avatar, banner and permissions.",
	category: "info",
	private: true,
	aliases: ["whois", "ui", ...Object.keys(OPENS_ON)],
	options: [{ name: "user", description: "The user to look up. Defaults to you.", type: "user" }],

	async run(interaction) {
		const target = interaction.options.getUser("user") ?? interaction.user;
		const view = OPENS_ON[interaction.typedAs ?? ""] ?? "info";
		const member = interaction.guild ? await interaction.guild.members.fetch(target.id).catch(() => null) : null;
		if (view === "permissions" && member === null) throw new UserFacingError("That member is not in this server.");

		await reply(interaction, {
			embeds: [
				view === "avatar"
					? avatarEmbed(target)
					: view === "permissions" && member !== null
						? userPermissionsEmbed(member)
						: userInfoEmbed(target, member),
			],
			components: [userInfoControls(view, target.id, interaction.user.id, member !== null)],
		});
	},
});
