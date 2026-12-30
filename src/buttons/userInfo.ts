import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { avatarEmbed, bannerEmbed, isUserView, userInfoControls, userInfoEmbed, userPermissionsEmbed } from "@lib/info";

export default defineButton({
	id: "userinfo",
	ownerOnly: true,

	async run(interaction, context) {
		if (!interaction.isButton()) return;

		const [targetId, ownerId = interaction.user.id] = context.args;
		if (targetId === undefined || !isUserView(context.action)) {
			throw new UserFacingError("That button is no longer valid.");
		}

		const target = await context.client.users.fetch(targetId).catch(() => null);
		if (!target) throw new UserFacingError("I could not find that user any more.");

		const member = interaction.guild ? await interaction.guild.members.fetch(targetId).catch(() => null) : null;
		const embedFor = {
			info: () => userInfoEmbed(target, member),
			avatar: () => avatarEmbed(target),
			banner: () => bannerEmbed(target),
			permissions: () => {
				if (member === null) throw new UserFacingError("That member is no longer in this server.");
				return userPermissionsEmbed(member);
			},
		};

		await interaction.update({
			embeds: [await embedFor[context.action]()],
			components: [userInfoControls(context.action, targetId, ownerId, member !== null)],
		});
	},
});
