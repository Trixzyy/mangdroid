import { ChannelType, MessageFlags } from "discord.js";
import { strings } from "@config/strings";
import { defineButton } from "@core/button";
import { checkOpenControl, refusalText } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { readerLanguage } from "@core/language";
import { getTicketByChannel, getTicketSetup } from "@database/repositories/ticketRepository";
import { embed, successEmbed } from "@lib/discord";
import {
	changeFromPicks,
	changeTicketPeople,
	claimTicketFor,
	closeTicket,
	lockTicket,
	openTicket,
	peopleOutcomeText,
	requireTranscriptPostable,
	TICKET_COMMAND,
	TICKET_ID,
	ticketClosing,
	ticketPeoplePanel,
} from "@lib/tickets";

export default defineButton({
	id: TICKET_ID,

	async run(interaction, context) {
		const guild = interaction.guild;
		if (!guild) throw new UserFacingError(strings.generic.guildOnly);

		const setup = await getTicketSetup(guild.id, { evenIfOff: context.action !== "open" });
		if (!setup) throw new UserFacingError("The ticket system is not configured in this server.");

		// The panel button is pressed outside any ticket, so it runs before the checks every other action needs.
		if (context.action === "open") {
			if (!interaction.isButton()) return;

			// Anybody may press it, so it passes what every open control does: the pause, the blacklist and `/ticket`'s switch.
			const refused = await checkOpenControl(
				context.client,
				{ userId: interaction.user.id, guildId: guild.id, locale: interaction.locale },
				TICKET_COMMAND,
			);
			if (refused !== null) throw new UserFacingError(refusalText(refused));

			await interaction.deferReply({ flags: MessageFlags.Ephemeral });
			const channel = await openTicket(guild, setup, interaction.user);
			await interaction.editReply({ embeds: [successEmbed(`${strings.ticket.created} ${channel.toString()}`)] });
			return;
		}

		const ticket = await getTicketByChannel(interaction.channelId ?? "");
		if (!ticket) throw new UserFacingError("This is not a ticket channel.");

		const channel = interaction.channel;
		if (channel?.type !== ChannelType.GuildText) throw new UserFacingError(strings.ticket.error);

		const member = await guild.members.fetch(interaction.user.id).catch(() => null);
		const isHandler = member?.roles.cache.has(setup.handlerRoleId) === true;

		if (!isHandler && ticket.ownerId !== interaction.user.id) {
			throw new UserFacingError(strings.ticket.noPermissions);
		}

		// Only the handler role may act on somebody else's ticket; the owner gets close and nothing more.
		const requireHandler = (): void => {
			if (!isHandler) throw new UserFacingError(strings.ticket.noPermissions);
		};

		switch (context.action) {
			case "lock":
			case "unlock": {
				requireHandler();
				const locking = context.action === "lock";
				await lockTicket(channel, ticket, locking);
				await interaction.reply({ embeds: [successEmbed(locking ? strings.ticket.locked : strings.ticket.unlocked)] });
				return;
			}

			case "claim":
				requireHandler();
				await claimTicketFor(ticket, interaction.user.id);
				await interaction.reply({
					embeds: [successEmbed(`${strings.ticket.claimed} ${interaction.user.toString()}.`)],
				});
				return;

			case "members":
				requireHandler();
				await interaction.reply({ ...ticketPeoplePanel(ticket, setup), flags: MessageFlags.Ephemeral });
				return;

			case "people": {
				if (!interaction.isMentionableSelectMenu()) return;
				requireHandler();
				if (!member) throw new UserFacingError(strings.ticket.noPermissions);

				const change = changeFromPicks(
					ticket,
					setup,
					[...interaction.users.values()],
					[...guild.roles.cache.filter((role) => interaction.roles.has(role.id)).values()],
				);
				const outcome = await changeTicketPeople(channel, ticket, setup, member, change);
				await interaction.update(ticketPeoplePanel(outcome.ticket, setup, peopleOutcomeText(outcome, setup, false)));
				return;
			}

			case "close":
				if (ticketClosing(channel.id)) throw new UserFacingError(strings.ticket.alreadyClosing);
				await requireTranscriptPostable(context.client, setup, readerLanguage(interaction));
				await interaction.reply({
					embeds: [
						embed({
							category: "tickets",
							icon: "lock",
							title: strings.ticket.closingTitle,
							description: strings.ticket.closingDescription,
						}),
					],
				});
				await closeTicket(context.client, setup, ticket, channel, interaction.user);
				return;

			default:
				return;
		}
	},
});
