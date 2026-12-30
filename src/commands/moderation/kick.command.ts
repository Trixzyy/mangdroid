import { PermissionFlagsBits } from "discord.js";
import { strings } from "@config/strings";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { reply } from "@lib/discord";
import {
	actionEmbed,
	assertModeratable,
	DEFAULT_REASON,
	dmOutcomeText,
	kickMember,
	moderatorOf,
} from "@lib/moderation";

export default defineCommand({
	name: "kick",
	description: "Kicks a member from the server.",
	category: "moderation",
	defer: true,
	guildOnly: true,
	permissions: [PermissionFlagsBits.KickMembers],
	botPermissions: [PermissionFlagsBits.KickMembers],
	options: [
		{ name: "user", description: "The member to kick.", type: "user", required: true },
		{ name: "reason", description: "Why they are being kicked.", type: "string" },
	],

	async run(interaction) {
		const guild = inGuild(interaction);
		const target = interaction.options.getUser("user", true);
		const reason = interaction.options.getString("reason") ?? DEFAULT_REASON;

		const member = await guild.members.fetch(target.id).catch(() => null);
		if (!member) throw new UserFacingError(strings.moderation.memberNotFound);

		assertModeratable(interaction, member);
		const { dm } = await kickMember(guild, member, moderatorOf(interaction.user), reason);

		await reply(interaction, {
			embeds: [
				actionEmbed({
					action: "Member kicked",
					icon: "shield",
					guild,
					target,
					moderator: interaction.user,
					reason,
					extra: [{ name: "Told by DM", value: dmOutcomeText(dm) }],
				}),
			],
		});
	},
});
