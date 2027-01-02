import { ChannelType, PermissionFlagsBits } from "discord.js";
import {
	asMember,
	channelOption,
	type CommandInput,
	defineCommand,
	inGuild,
	roleOption,
	textChannelOption,
} from "@core/command";
import { icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { readerLanguage } from "@core/language";
import { disableTickets, getTicketSetup, saveTicketSetup } from "@database/repositories/ticketRepository";
import { embed, reply, requirePostable, successEmbed } from "@lib/discord";
import {
	applyTranscriptSettings,
	canHostTranscripts,
	changeTicketPeople,
	normaliseTicketSetup,
	transcriptSettingsOf,
	transcriptSettingsFields,
	peopleOutcomeText,
	publishTicketPanel,
	staffRoleProblem,
	TICKET_COMMAND,
	ticketForStaff,
} from "@lib/tickets";
import { TRANSCRIPT_KEEP_DAYS, TRANSCRIPT_MODES, type TranscriptSettings } from "@testify/shared";

/** `/ticket add` and `/ticket remove` share everything but the direction. */
async function changePeople(interaction: CommandInput, adding: boolean): Promise<void> {
	const guild = inGuild(interaction);
	const member = asMember(interaction);
	const user = interaction.options.getUser("member");
	const role = interaction.options.getRole("role") === null ? null : roleOption(interaction, "role");
	if (!user && !role) throw new UserFacingError("Name a member, a role, or both.");

	const { setup, ticket } = await ticketForStaff(guild, interaction.channel?.id ?? null, member);
	const channel = interaction.channel;
	if (channel?.type !== ChannelType.GuildText) throw new UserFacingError("Run this inside a ticket channel.");

	const outcome = await changeTicketPeople(
		channel,
		ticket,
		setup,
		member,
		adding
			? { addUsers: user ? [user] : [], addRoles: role ? [role] : [] }
			: { removeUserIds: user ? [user.id] : [], removeRoleIds: role ? [role.id] : [] },
	);
	await reply(interaction, {
		embeds: [embed({ category: "tickets", description: peopleOutcomeText(outcome, setup) })],
		allowedMentions: { parse: [] },
	});
}

const PEOPLE_OPTIONS = (verb: string) =>
	[
		{ name: "member", description: `The member to ${verb}.`, type: "user" },
		{ name: "role", description: `The role to ${verb}.`, type: "role" },
	] as const;

export default defineCommand({
	name: TICKET_COMMAND,
	description: "Sets up the ticket panel members use to contact your staff.",
	category: "tickets",
	private: true,
	guildOnly: true,
	botPermissions: [PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageRoles],

	subcommands: [
		{
			name: "setup",
			description: "Posts the ticket panel and saves where tickets should go.",
			permissions: [PermissionFlagsBits.ManageGuild],
			options: [
				{ name: "panel-channel", description: "Where the panel is posted.", type: "channel", required: true },
				{ name: "category", description: "The category new tickets are created in.", type: "channel", required: true },
				{
					name: "transcripts",
					description: "Where closed-ticket transcripts are sent.",
					type: "channel",
					required: true,
				},
				{ name: "staff-role", description: "The role that can see and handle tickets.", type: "role", required: true },
				{ name: "message", description: "The text shown on the panel.", type: "string", maxLength: 1_000 },
				{ name: "button-label", description: "The text on the button.", type: "string", maxLength: 40 },
			],

			async run(interaction) {
				const guild = inGuild(interaction);

				const staffRole = roleOption(interaction, "staff-role");
				const previous = await getTicketSetup(guild.id, { evenIfOff: true });
				if (staffRole.id !== previous?.handlerRoleId) {
					const mentionsEveryRole = interaction.memberPermissions?.has(PermissionFlagsBits.MentionEveryone) === true;
					const problem = staffRoleProblem(guild, staffRole.id, mentionsEveryRole);
					if (problem !== null) throw new UserFacingError(problem);
				}

				const panelChannel = textChannelOption(interaction, "panel-channel");
				if (!panelChannel) throw new UserFacingError("Pick a channel I can post the panel in.");
				const language = readerLanguage(interaction);
				requirePostable(panelChannel, language, [PermissionFlagsBits.EmbedLinks]);

				const category = channelOption(interaction, "category");
				if (category?.type !== ChannelType.GuildCategory) {
					throw new UserFacingError("The category has to be an actual channel category.");
				}

				const transcripts = textChannelOption(interaction, "transcripts");
				if (!transcripts) throw new UserFacingError("Pick a channel I can send transcripts to.");
				requirePostable(transcripts, language, [PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles]);

				// Wording left out is kept, so changing the staff role does not reword the panel.
				const settings = normaliseTicketSetup(previous);
				const description = interaction.options.getString("message") ?? settings.description;
				const buttonLabel = interaction.options.getString("button-label") ?? settings.buttonLabel;

				const messageId = await publishTicketPanel(
					guild,
					{ ...settings, panelChannelId: panelChannel.id, description, buttonLabel },
					previous?.channelId === panelChannel.id ? previous.messageId : null,
				);

				await saveTicketSetup(guild.id, {
					channelId: panelChannel.id,
					categoryId: category.id,
					transcriptChannelId: transcripts.id,
					handlerRoleId: staffRole.id,
					everyoneRoleId: guild.roles.everyone.id,
					description,
					buttonLabel,
					buttonEmoji: icon("ticket"),
					messageId,
					enabled: true,
				});

				await reply(interaction, {
					embeds: [successEmbed(`Ticket panel posted in ${panelChannel}.`)],
				});
			},
		},
		{
			name: "status",
			description: "Shows how tickets are currently configured.",
			permissions: [PermissionFlagsBits.ManageGuild],
			async run(interaction) {
				const guild = inGuild(interaction);
				const setup = await getTicketSetup(guild.id);

				if (!setup) throw new UserFacingError("Tickets are not set up yet. Run `/ticket setup` first.");

				await reply(interaction, {
					embeds: [
						embed({
							category: "tickets",
							icon: "ticket",
							title: "Ticket settings",
							fields: [
								{ name: "Opened in", value: `<#${setup.channelId}>`, inline: true },
								{ name: "Kept in", value: `<#${setup.categoryId}>`, inline: true },
								{ name: "Answered by", value: `<@&${setup.handlerRoleId}>`, inline: true },
								{ name: "Transcripts go to", value: `<#${setup.transcriptChannelId}>` },
								...transcriptSettingsFields(
									transcriptSettingsOf(setup, canHostTranscripts(guild)),
									canHostTranscripts(guild),
								),
							],
						}),
					],
				});
			},
		},
		{
			name: "disable",
			description: "Turns the ticket system off. Existing ticket channels are left alone.",
			permissions: [PermissionFlagsBits.ManageGuild],
			async run(interaction) {
				const guild = inGuild(interaction);

				if (!(await disableTickets(guild.id))) {
					throw new UserFacingError("Tickets were not set up in this server.");
				}

				await reply(interaction, {
					embeds: [successEmbed("Tickets are off. The panel message can be deleted by hand.")],
				});
			},
		},
		{
			name: "transcripts",
			description: "Chooses how closed tickets are kept and who can read them back.",
			permissions: [PermissionFlagsBits.ManageGuild],
			options: [
				{
					name: "mode",
					description: "A link to a page behind sign-in, the HTML file, or both.",
					type: "string",
					choices: TRANSCRIPT_MODES.map((mode) => ({ name: mode, value: mode })),
				},
				{
					name: "keep-days",
					description: "How long a hosted transcript is kept.",
					type: "integer",
					choices: TRANSCRIPT_KEEP_DAYS.map((days) => ({ name: `${String(days)} days`, value: days })),
				},
				{ name: "copy-images", description: "Keep copies of images, which Discord's links lose.", type: "boolean" },
				{ name: "opener-can-view", description: "Let whoever opened a ticket read it back.", type: "boolean" },
				{ name: "members-can-view", description: "Let people added to a ticket read it back.", type: "boolean" },
				{ name: "dm-opener", description: "Send whoever opened a ticket its link when it closes.", type: "boolean" },
			],
			async run(interaction) {
				const guild = inGuild(interaction);
				const patch: Partial<TranscriptSettings> = {};
				const mode = interaction.options.getString("mode");
				const keepDays = interaction.options.getInteger("keep-days");
				const flags = {
					copyImages: interaction.options.getBoolean("copy-images"),
					openerCanView: interaction.options.getBoolean("opener-can-view"),
					membersCanView: interaction.options.getBoolean("members-can-view"),
					dmOpener: interaction.options.getBoolean("dm-opener"),
				};

				const chosenMode = TRANSCRIPT_MODES.find((one) => one === mode);
				if (chosenMode !== undefined) patch.mode = chosenMode;
				const chosenDays = TRANSCRIPT_KEEP_DAYS.find((one) => one === keepDays);
				if (chosenDays !== undefined) patch.keepDays = chosenDays;
				for (const [key, value] of Object.entries(flags) as [keyof typeof flags, boolean | null][]) {
					if (value !== null) patch[key] = value;
				}

				const changing = Object.keys(patch).length > 0;
				const setup = changing ? null : await getTicketSetup(guild.id);
				if (!changing && !setup) throw new UserFacingError("Tickets are not set up yet. Run `/ticket setup` first.");
				const settings = changing
					? await applyTranscriptSettings(guild, patch)
					: transcriptSettingsOf(setup, canHostTranscripts(guild));
				await reply(interaction, {
					embeds: [
						embed({
							category: "tickets",
							icon: "ticket",
							title: changing ? "Transcript settings saved" : "Transcript settings",
							fields: transcriptSettingsFields(settings, canHostTranscripts(guild)),
						}),
					],
				});
			},
		},
		{
			name: "add",
			description: "Lets a member or a role into the ticket this is run in.",
			options: [...PEOPLE_OPTIONS("let in")],
			async run(interaction) {
				await changePeople(interaction, true);
			},
		},
		{
			name: "remove",
			description: "Takes a member or a role off the ticket this is run in.",
			options: [...PEOPLE_OPTIONS("take off")],
			async run(interaction) {
				await changePeople(interaction, false);
			},
		},
	],
});
