import { defineCommand, roleOption } from "@core/command";
import { UserFacingError } from "@core/errors";
import { card, fact, factsInline, reply, withoutPings } from "@lib/discord";
import { discordTime, escapeMarkdown, formatNumber } from "@lib/format";
import { allowedText } from "@lib/info";

export default defineCommand({
	name: "role-info",
	description: "Shows information about a role.",
	category: "info",
	private: true,
	guildOnly: true,
	options: [{ name: "role", description: "The role to look up.", type: "role", required: true }],

	async run(interaction) {
		const role = roleOption(interaction, "role");
		if (!role) throw new UserFacingError("I could not find that role in this server.");
		if (role.name === "@everyone") throw new UserFacingError("The `@everyone` role has no useful information.");

		await reply(
			interaction,
			withoutPings(
				card({
					category: "info",
					...(role.colors.primaryColor === 0 ? {} : { accent: role.hexColor }),
					icon: "tag",
					title: escapeMarkdown(role.name),
					headline: [
						`**${formatNumber(role.members.size)}** ${role.members.size === 1 ? "member has" : "members have"} ${role.toString()}`,
						role.managed && "It belongs to an app or to boosting, so it cannot be given by hand.",
					],
					sections: [
						{
							lines: [
								factsInline(
									fact("Colour", role.colors.primaryColor !== 0 && role.hexColor),
									fact("Position", role.position),
								),
								factsInline(
									role.hoist ? "Shown on its own in the member list" : "",
									role.mentionable ? "Anybody can mention it" : "",
								),
								fact("Created", discordTime(role.createdAt, "R")),
							],
						},
						{ icon: "shield", title: "What it allows", lines: [allowedText(role.permissions)] },
					],
					hint: `Role ID ${role.id}`,
				}),
			),
		);
	},
});
