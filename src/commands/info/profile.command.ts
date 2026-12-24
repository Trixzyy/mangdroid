import { strings } from "@config/strings";
import { defineCommand } from "@core/command";
import { UserFacingError } from "@core/errors";
import { findAccount } from "@database/repositories/economyRepository";
import { deleteProfile, getProfile } from "@database/repositories/profileRepository";
import { embed, groupsOf, iconFact, linesOf, reply, successEmbed } from "@lib/discord";
import { wornLook } from "@lib/economy";
import { discordTime, escapeMarkdown } from "@lib/format";
import { type ProfileProblem, profileProblem, saveOwnProfile } from "@lib/info";
import { PROFILE_LIMITS, profileBody } from "@testify/shared";

const NOT_SET = "Not set";

function orNotSet(text: string | null): string {
	return text === null || text === "" ? NOT_SET : text;
}

const PROBLEM_TEXT: Record<ProfileProblem, string> = {
	profanity: strings.generic.profanity,
	birthday: "Write the birthday as a real date, `YYYY-MM-DD`, no later than today.",
};

export default defineCommand({
	name: "profile",
	description: "Views and edits your public profile.",
	category: "info",
	private: true,
	subcommands: [
		{
			name: "view",
			description: "Look at a profile.",
			options: [{ name: "user", description: "Whose profile. Defaults to you.", type: "user" }],
			async run(interaction) {
				const target = interaction.options.getUser("user") ?? interaction.user;
				const profile = await getProfile(target.id);
				if (!profile) throw new UserFacingError(`${escapeMarkdown(target.username)} has not set up a profile yet.`);

				const account = interaction.guild === null ? null : await findAccount(interaction.guild.id, target.id);
				const look = account === null ? {} : wornLook(account);

				await reply(interaction, {
					embeds: [
						embed({
							category: "info",
							colour: look.colour,
							title: `${escapeMarkdown(target.displayName)}'s profile`,
							icon: "pencil",
							description: groupsOf(
								profile.about,
								linesOf(
									iconFact(look.icon ?? "star", "Title", look.title),
									iconFact("music", "Favourite song", orNotSet(profile.favouriteSong)),
									iconFact("controller", "Favourite game", orNotSet(profile.favouriteGame)),
									iconFact("star", "Hobbies", orNotSet(profile.hobbies)),
									iconFact(
										"cake",
										"Birthday",
										profile.birthday === null ? NOT_SET : discordTime(profile.birthday, "D"),
									),
								),
								target.id === interaction.user.id
									? "-# This is the card others see about you. `/profile set` changes it."
									: "-# Members write these themselves. Yours is `/profile set`.",
							),
							thumbnail: target.displayAvatarURL({ size: 512 }),
						}),
					],
				});
			},
		},
		{
			name: "set",
			description: "Create or update your profile.",
			options: [
				{
					name: "about",
					description: "A short bio.",
					type: "string",
					required: true,
					maxLength: PROFILE_LIMITS.about,
				},
				{
					name: "favourite-song",
					description: "Your favourite song.",
					type: "string",
					required: true,
					maxLength: PROFILE_LIMITS.favouriteSong,
				},
				{
					name: "favourite-game",
					description: "Your favourite game.",
					type: "string",
					maxLength: PROFILE_LIMITS.favouriteGame,
				},
				{ name: "hobbies", description: "What you do for fun.", type: "string", maxLength: PROFILE_LIMITS.hobbies },
				{ name: "birthday", description: "Your birthday, as YYYY-MM-DD.", type: "string" },
			],
			async run(interaction) {
				const parsed = profileBody.safeParse({
					about: interaction.options.getString("about", true),
					favouriteSong: interaction.options.getString("favourite-song", true),
					favouriteGame: interaction.options.getString("favourite-game"),
					hobbies: interaction.options.getString("hobbies"),
					birthday: interaction.options.getString("birthday"),
				});
				if (!parsed.success)
					throw new UserFacingError(
						"Write a bio and a favourite song. Every answer has to fit its limit, and none can contain HTML.",
					);

				const problem = profileProblem(parsed.data);
				if (problem !== null) throw new UserFacingError(PROBLEM_TEXT[problem]);

				await saveOwnProfile(interaction.user.id, parsed.data);

				await reply(interaction, {
					embeds: [successEmbed("Your profile has been saved.")],
				});
			},
		},
		{
			name: "delete",
			description: "Delete your profile.",
			async run(interaction) {
				const removed = await deleteProfile(interaction.user.id);
				if (!removed) throw new UserFacingError("You do not have a profile to delete.");

				await reply(interaction, {
					embeds: [successEmbed("Your profile has been deleted.")],
				});
			},
		},
	],
});
