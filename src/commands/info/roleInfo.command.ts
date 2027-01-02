import { defineCommand, inGuild, roleOption } from "@core/command";
import { inlineIcon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { card, iconFact, reply, withoutPings } from "@lib/discord";
import { discordTime, escapeMarkdown, formatNumber, yesNo } from "@lib/format";
import { permissionCount, permissionSections } from "@lib/info";

export default defineCommand({
	name: "role-info",
	description: "Shows information about a role.",
	category: "info",
	private: true,
	guildOnly: true,
	options: [{ name: "role", description: "The role to look up.", type: "role", required: true }],

	async run(interaction) {
		const role = roleOption(interaction, "role");
		if (role.name === "@everyone") throw new UserFacingError("The `@everyone` role has no useful information.");

		await interaction.deferReply();
		// The role's own list holds only the members the bot has met since it started.
		const holders = await inGuild(interaction)
			.roles.fetchMemberCounts()
			.then((counts) => counts.get(role.id) ?? 0)
			.catch(() => role.members.size);

		await reply(
			interaction,
			withoutPings(
				card({
					category: "info",
					...(role.colors.primaryColor === 0 ? {} : { accent: role.hexColor }),
					icon: "tag",
					title: escapeMarkdown(role.name),
					headline: [
						`**${formatNumber(holders)}** ${holders === 1 ? "member has" : "members have"} ${role.toString()}`,
					],
					sections: [
						{
							lines: [
								iconFact("image", "Colour", role.colors.primaryColor === 0 ? "None" : role.hexColor),
								iconFact("hash", "Position", role.position),
								iconFact("community", "Shown separately", yesNo(role.hoist)),
								iconFact("megaphone", "Anybody can mention it", yesNo(role.mentionable)),
								iconFact("settings", "Run by an app", yesNo(role.managed)),
								iconFact("clock", "Created", discordTime(role.createdAt, "R")),
							],
						},
						{ lines: [`${inlineIcon("shield")} **Allows** ${permissionCount(role.permissions)}`] },
						...permissionSections(role.permissions, { missing: false }),
					],
					hint: `Role ID ${role.id}`,
				}),
			),
		);
	},
});
