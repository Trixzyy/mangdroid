import { PermissionFlagsBits } from "discord.js";
import { defineCommand, inGuild } from "@core/command";
import { getInviteSettings, latestJoinOf, standingOf, topInviters } from "@database/repositories/inviteRepository";
import { embed, groupsOf, iconFact, linesOf, peopleById, reply } from "@lib/discord";
import { escapeMarkdown, formatNumber } from "@lib/format";
import { INVITE_COMMAND, inviteSettingsPanel, readInviteSettings, standingLines } from "@lib/invites";
import { INVITE_LIMITS } from "@testify/shared";

/** Nothing counted and nobody counting look the same without this. */
async function offNote(guildId: string): Promise<string> {
	if ((await getInviteSettings(guildId))?.enabled === true) return "";
	return "-# Invite tracking is off here. Somebody with Manage Server can turn it on with `/invites settings`.";
}

export default defineCommand({
	name: INVITE_COMMAND,
	description: "Shows whose invites brought members in, and turns invite tracking on.",
	category: "community",
	guildOnly: true,
	subcommands: [
		{
			name: "view",
			description: "Shows how many members somebody's invites brought in, and whose invite they joined with.",
			options: [{ name: "user", description: "Whose invites to show. Defaults to you.", type: "user" }],
			async run(interaction) {
				const guild = inGuild(interaction);
				const target = interaction.options.getUser("user") ?? interaction.user;
				const [standing, joined, note] = await Promise.all([
					standingOf(guild.id, target.id),
					latestJoinOf(guild.id, target.id),
					offNote(guild.id),
				]);

				const inviterId = joined?.inviterId ?? null;
				const joinedWith =
					joined?.vanity === true
						? "the server's own link"
						: inviterId !== null && `${(await peopleById(interaction.client, [inviterId]))(inviterId)}'s invite`;

				await reply(interaction, {
					embeds: [
						embed({
							category: "community",
							icon: "mail",
							title: `${escapeMarkdown(target.username)}'s invites`,
							description: groupsOf(
								`Their invites brought in **${formatNumber(standing.joins)}** ${standing.joins === 1 ? "member" : "members"}.`,
								linesOf(
									iconFact("community", "Still here", formatNumber(standing.joins - standing.left)),
									iconFact("reply", "Left since", formatNumber(standing.left)),
									iconFact("mail", "They joined with", joinedWith || "Not known"),
								),
								note,
							),
						}),
					],
					allowedMentions: { parse: [] },
				});
			},
		},
		{
			name: "top",
			description: "Shows the members whose invites brought in the most people who stayed.",
			async run(interaction) {
				const guild = inGuild(interaction);
				const [top, note] = await Promise.all([topInviters(guild.id, INVITE_LIMITS.top), offNote(guild.id)]);
				const nameOf = await peopleById(
					interaction.client,
					top.map((standing) => standing.inviterId),
				);
				const description = groupsOf(standingLines(top, nameOf), note);

				await reply(interaction, {
					embeds: [
						embed({
							category: "community",
							icon: "mail",
							title: "Top inviters",
							description,
						}),
					],
					allowedMentions: { parse: [] },
				});
			},
		},
		{
			name: "settings",
			description: "Turns invite tracking on or off, and picks where joins are announced.",
			private: true,
			permissions: [PermissionFlagsBits.ManageGuild],
			async run(interaction) {
				const guild = inGuild(interaction);
				await reply(interaction, inviteSettingsPanel(await readInviteSettings(guild), interaction.user.id));
			},
		},
	],
});
