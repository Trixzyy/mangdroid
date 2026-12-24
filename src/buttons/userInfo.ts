import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { avatarEmbed, bannerEmbed, userInfoControls, userInfoEmbed } from "@lib/info";

export default defineButton({
	id: "userinfo",
	ownerOnly: true,

	async run(interaction, context) {
		if (!interaction.isButton()) return;

		const [targetId, ownerId = interaction.user.id] = context.args;
		if (targetId === undefined) throw new UserFacingError("That button is no longer valid.");

		const target = await context.client.users.fetch(targetId).catch(() => null);
		if (!target) throw new UserFacingError("I could not find that user any more.");

		const member = interaction.guild ? await interaction.guild.members.fetch(targetId).catch(() => null) : null;

		const shown = context.action === "banner" || context.action === "info" ? context.action : "avatar";
		const embeds =
			shown === "banner"
				? [await bannerEmbed(target)]
				: shown === "info"
					? [userInfoEmbed(target, member)]
					: [avatarEmbed(target)];

		await interaction.update({ embeds, components: [userInfoControls(shown, targetId, ownerId)] });
	},
});
