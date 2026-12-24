import { strings } from "@config/strings";
import { theme } from "@config/theme";
import { type TestifyClient } from "@core/client";
import { type CommandInput, defineCommand } from "@core/command";
import { SetupError, UserFacingError } from "@core/errors";
import { logAuthor, loggedUser, loggedUserText, postToLogChannel, placeFields } from "@lib/bot";
import { embed, reply, successEmbed } from "@lib/discord";
import { containsProfanity } from "@lib/moderation";

async function reportBug(interaction: CommandInput, client: TestifyClient): Promise<void> {
	const channelId = client.env.CHANNEL_BUG_REPORT_LOG;
	if (channelId === undefined) throw new SetupError("Bug reporting is not configured on this instance.");

	const user = loggedUser(interaction.user);
	const landed = await postToLogChannel(client, channelId, {
		embeds: [
			embed({
				colour: theme.colours.notice,
				author: logAuthor(user),
				icon: "flag",
				title: "Bug report",
				description: `### ${interaction.options.getString("summary", true)}\n${interaction.options.getString("details", true)}`,
				fields: [{ name: "Reported by", value: loggedUserText(user), inline: true }, ...placeFields(interaction)],
				thumbnail: user.avatarUrl,
			}),
		],
		allowedMentions: { parse: [] },
	});
	if (!landed) throw new SetupError("Bug reporting is set up with a channel the bot cannot post in.");

	await reply(interaction, { embeds: [successEmbed("Thanks. Your report has been sent.")] });
}

async function suggestIdea(interaction: CommandInput, client: TestifyClient): Promise<void> {
	const channelId = client.env.CHANNEL_SUGGESTION_LOG;
	if (channelId === undefined) throw new SetupError("Suggestions are not configured on this instance.");

	const suggestion = interaction.options.getString("suggestion", true);
	if (containsProfanity(suggestion)) throw new UserFacingError(strings.generic.profanity);

	const user = loggedUser(interaction.user);
	const landed = await postToLogChannel(client, channelId, {
		embeds: [
			embed({
				colour: theme.colours.info,
				author: logAuthor(user),
				icon: "bulb",
				title: "Suggestion",
				description: suggestion,
				fields: [{ name: "Suggested by", value: loggedUserText(user), inline: true }, ...placeFields(interaction)],
				thumbnail: user.avatarUrl,
			}),
		],
		allowedMentions: { parse: [] },
	});
	if (!landed) throw new SetupError("Suggestions are set up with a channel the bot cannot post in.");

	await reply(interaction, { embeds: [successEmbed("Thanks. Your suggestion has been sent.")] });
}

export default defineCommand({
	name: "feedback",
	description: "Tells the bot's developers about a bug or an idea.",
	category: "developer",
	private: true,
	cooldown: 60_000,
	subcommands: [
		{
			name: "bug",
			description: "Reports a bug to the developers.",
			aliases: ["bug-report"],
			options: [
				{
					name: "summary",
					description: "What went wrong.",
					type: "string",
					required: true,
					maxLength: 200,
					takesLinks: true,
				},
				{
					name: "details",
					description: "Steps to reproduce it.",
					type: "string",
					required: true,
					maxLength: 1_500,
					takesLinks: true,
				},
			],
			run: reportBug,
		},
		{
			name: "idea",
			description: "Sends a suggestion to the developers.",
			aliases: ["suggest"],
			options: [
				{
					name: "suggestion",
					description: "Your idea.",
					type: "string",
					required: true,
					maxLength: 1_500,
					takesLinks: true,
				},
			],
			run: suggestIdea,
		},
	],
});
