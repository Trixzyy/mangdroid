import {
	type AttachmentBuilder,
	ButtonStyle,
	ChannelType,
	DiscordAPIError,
	type Guild,
	type MessageCreateOptions,
	type OverwriteResolvable,
	PermissionFlagsBits,
	RESTJSONErrorCodes,
	type TextChannel,
	type User,
} from "discord.js";
import { TICKET } from "@config/constants";
import { type BotLanguage } from "@config/languages";
import { strings } from "@config/strings";
import { customId } from "@core/button";
import { type TestifyClient } from "@core/client";
import { toError, UserFacingError } from "@core/errors";
import { type TicketRecord, type TicketSetupRecord } from "@database/models/tickets.schema";
import {
	claimTicket,
	createTicket,
	deleteTicket,
	findOpenTicket,
	setTicketLocked,
} from "@database/repositories/ticketRepository";
import { linesOf } from "@lib/discord/card.util";
import { createChannelIn, requirePostable } from "@lib/discord/channels.util";
import { button, linkButton, row } from "@lib/discord/components.util";
import { embed } from "@lib/discord/embeds.util";
import { personById, personText } from "@lib/discord/people.util";
import { escapeMarkdown } from "@lib/format/format.util";
import { transcriptDelivery, transcriptSettingsOf } from "@lib/tickets/ticketActions.util";
import { addedTo } from "@lib/tickets/ticketMembers.util";
import { TICKET_ID } from "@lib/tickets/tickets.constants";
import { hostTranscript } from "@lib/tickets/transcript.util";
import { drawFile } from "@lib/tickets/transcriptDraw.util";
import { type TranscriptSettings } from "@testify/shared";

const inWords = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** A ticket from opening to closing: its channel, its permissions, its record and its transcript. */

export function ticketControls() {
	return row(
		button({
			id: customId(TICKET_ID, "close"),
			label: strings.ticket.closeLabel,
			icon: "cross",
			style: ButtonStyle.Danger,
		}),
		button({
			id: customId(TICKET_ID, "lock"),
			label: strings.ticket.lockLabel,
			icon: "lock",
			style: ButtonStyle.Secondary,
		}),
		button({
			id: customId(TICKET_ID, "unlock"),
			label: strings.ticket.unlockLabel,
			icon: "unlock",
			style: ButtonStyle.Secondary,
		}),
		button({
			id: customId(TICKET_ID, "claim"),
			label: strings.ticket.claimLabel,
			icon: "check",
			style: ButtonStyle.Success,
		}),
		button({
			id: customId(TICKET_ID, "members"),
			label: strings.ticket.manageLabel,
			icon: "plus",
			style: ButtonStyle.Primary,
		}),
	);
}

/** Tickets being opened, keyed `guildId:userId`, so a double press cannot make two channels for one person. */
const opening = new Set<string>();

/** One open ticket per person, in a private channel only they and the handler role can see. */
export async function openTicket(guild: Guild, setup: TicketSetupRecord, owner: User): Promise<TextChannel> {
	const key = `${guild.id}:${owner.id}`;
	if (opening.has(key)) throw new UserFacingError(strings.ticket.alreadyExists);

	opening.add(key);
	try {
		return await openTicketChannel(guild, setup, owner);
	} finally {
		opening.delete(key);
	}
}

const TALK_IN_TICKET = [
	PermissionFlagsBits.ViewChannel,
	PermissionFlagsBits.SendMessages,
	PermissionFlagsBits.ReadMessageHistory,
	PermissionFlagsBits.AttachFiles,
];

async function createTicketChannel(guild: Guild, setup: TicketSetupRecord, owner: User): Promise<TextChannel> {
	const permissionOverwrites: OverwriteResolvable[] = [
		{ id: setup.everyoneRoleId, deny: [PermissionFlagsBits.ViewChannel] },
		{ id: guild.client.user.id, allow: TALK_IN_TICKET },
		{ id: owner.id, allow: TALK_IN_TICKET },
		{
			id: setup.handlerRoleId,
			allow: [
				PermissionFlagsBits.ViewChannel,
				PermissionFlagsBits.SendMessages,
				PermissionFlagsBits.ReadMessageHistory,
				PermissionFlagsBits.ManageMessages,
			],
		},
	];
	try {
		return await createChannelIn(guild, setup.categoryId, {
			name: `${TICKET.namePrefix}${owner.username}`.slice(0, 100),
			type: ChannelType.GuildText,
			permissionOverwrites,
		});
	} catch (error) {
		if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.MissingPermissions) {
			throw new UserFacingError(strings.ticket.cannotCreate);
		}
		if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.MaximumNumberOfGuildChannelsReached) {
			throw new UserFacingError(strings.ticket.noRoom);
		}
		throw error;
	}
}

async function openTicketChannel(guild: Guild, setup: TicketSetupRecord, owner: User): Promise<TextChannel> {
	const open = await findOpenTicket(guild.id, owner.id);
	if (open !== null) {
		// One the bot cannot see has no Close button and never will, so it holds nobody back from a new one.
		if (guild.channels.cache.get(open.channelId)?.viewable) throw new UserFacingError(strings.ticket.alreadyExists);
		await deleteTicket(open.channelId);
	}
	if (!guild.roles.cache.has(setup.handlerRoleId)) throw new UserFacingError(strings.ticket.staffRoleGone);

	const channel = await createTicketChannel(guild, setup, owner);

	try {
		await createTicket({ guildId: guild.id, ownerId: owner.id, channelId: channel.id });
		await channel.send({
			content: `${owner.toString()} <@&${setup.handlerRoleId}>`,
			allowedMentions: { users: [owner.id], roles: [setup.handlerRoleId] },
			embeds: [
				embed({
					category: "tickets",
					title: strings.ticket.welcomeTitle,
					description: strings.ticket.welcomeDescription,
				}),
			],
			components: [ticketControls()],
		});
	} catch (error) {
		// Without its record or its buttons nothing could ever close it, and it would hold back the next one.
		await Promise.allSettled([deleteTicket(channel.id), channel.delete("The ticket could not be opened")]);
		throw error;
	}
	return channel;
}

/** Locking takes the owner's voice away; the handlers can still write. */
export async function lockTicket(channel: TextChannel, ticket: TicketRecord, locking: boolean): Promise<void> {
	if (ticket.isLocked === locking) {
		throw new UserFacingError(locking ? strings.ticket.alreadyLocked : strings.ticket.alreadyUnlocked);
	}

	await channel.permissionOverwrites.edit(ticket.ownerId, { SendMessages: !locking });
	await setTicketLocked(channel.id, locking);
}

export async function claimTicketFor(ticket: TicketRecord, moderatorId: string): Promise<void> {
	if (!(await claimTicket(ticket.channelId, moderatorId))) {
		// Read before the claim, so a handler who won the race a moment ago is not named yet.
		throw new UserFacingError(
			ticket.claimedById === null
				? "Somebody else has just claimed this ticket."
				: `${strings.ticket.alreadyClaimed} <@${ticket.claimedById}>.`,
		);
	}
}

/** The link a transcript's button opens; the dashboard is on whenever this is called, so the base address is set. */
export function transcriptUrl(baseUrl: string, token: string): string {
	return new URL(`/t/${token}`, baseUrl).toString();
}

/** Stores the hosted page when the server wants one, and answers with its link, or null to fall back to the file. */
async function hostedLink(
	client: TestifyClient,
	settings: TranscriptSettings,
	ticket: TicketRecord,
	setup: TicketSetupRecord,
	channel: TextChannel,
	closedBy: User,
): Promise<string | null> {
	const baseUrl = client.env.DASHBOARD_BASE_URL;
	if (baseUrl === undefined) return null;

	try {
		const owner = await client.users.fetch(ticket.ownerId).catch(() => null);
		const added = addedTo(ticket);
		const token = await hostTranscript({
			channel,
			settings,
			record: {
				guildId: ticket.guildId,
				ticketId: ticket.ticketId,
				ownerId: ticket.ownerId,
				ownerName: owner?.username ?? "unknown",
				memberIds: added.userIds,
				roleIds: added.roleIds,
				handlerRoleId: setup.handlerRoleId,
				closedById: closedBy.id,
				closedByName: closedBy.username,
			},
		});
		if (token === null) {
			client.logger.warn(
				{ guildId: ticket.guildId, ticketId: ticket.ticketId },
				"[TICKET] A transcript was too large to host, so it was attached as a file instead.",
			);
		}
		return token === null ? null : transcriptUrl(baseUrl, token);
	} catch (error) {
		client.logger.warn(
			{ err: toError(error), guildId: ticket.guildId, ticketId: ticket.ticketId },
			"[TICKET] A transcript could not be hosted, so it was attached as a file instead.",
		);
		return null;
	}
}

/** Refuses to close while a transcript file has nowhere to go; a channel that has gone does not keep a ticket open. */
export async function requireTranscriptPostable(
	client: TestifyClient,
	setup: TicketSetupRecord,
	language: BotLanguage = "en",
): Promise<void> {
	const canHost = client.env.DASHBOARD_ENABLED;
	if (!transcriptDelivery(transcriptSettingsOf(setup, canHost), canHost).file) return;

	const destination = await client.channels.fetch(setup.transcriptChannelId).catch(() => null);
	if (destination?.isTextBased() !== true || destination.isDMBased()) return;
	requirePostable(destination, language, [PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles]);
}

/** Hosts, attaches or both, as the server chose; a channel that has gone or refuses the bot still gets a hosted copy kept. */
async function fileTranscript(
	client: TestifyClient,
	setup: TicketSetupRecord,
	ticket: TicketRecord,
	channel: TextChannel,
	closedBy: User,
): Promise<void> {
	const canHost = client.env.DASHBOARD_ENABLED;
	const settings = transcriptSettingsOf(setup, canHost);
	const delivery = transcriptDelivery(settings, canHost);
	const link = delivery.hosted ? await hostedLink(client, settings, ticket, setup, channel, closedBy) : null;

	if (link !== null && settings.dmOpener) {
		const owner = await client.users.fetch(ticket.ownerId).catch(() => null);
		await owner
			?.send({
				embeds: [
					embed({
						category: "tickets",
						description: `Your ticket in **${escapeMarkdown(channel.guild.name)}** was closed. You can read it back for ${String(settings.keepDays)} days.`,
					}),
				],
				components: [row(linkButton("View transcript", link))],
			})
			.catch(() => undefined);
	}

	const destination = await client.channels.fetch(setup.transcriptChannelId).catch(() => null);
	if (destination?.isTextBased() !== true || !destination.isSendable()) {
		client.logger.warn(
			{ guildId: channel.guild.id, channelId: setup.transcriptChannelId },
			"[TICKETS] A ticket was closed with no transcript posted, because the bot could not post in the transcript channel. Check it is still there, or pick another with /ticket setup.",
		);
		return;
	}

	const attach = delivery.file || link === null;
	const files = attach ? await fileCopy(client, channel, ticket) : [];

	const post: MessageCreateOptions = {
		embeds: [
			embed({
				category: "tickets",
				title: `Ticket ${ticket.ticketId} closed`,
				fields: [
					{ name: strings.ticket.transcriptMember, value: personById(client, ticket.ownerId), inline: true },
					{
						name: strings.ticket.transcriptClaimed,
						value: ticket.claimedById === null ? "Nobody" : personById(client, ticket.claimedById),
						inline: true,
					},
					{ name: strings.ticket.transcriptModerator, value: personText(closedBy), inline: true },
				],
				description: linesOf(
					link !== null &&
						`-# ${readersOf(settings)} can open the transcript, after signing in. It is kept for ${String(settings.keepDays)} days.`,
					link === null &&
						files.length === 0 &&
						"The transcript could not be made, because the ticket’s messages could not be read.",
				),
			}),
		],
		components: link === null ? [] : [row(linkButton("View transcript", link))],
		files,
		allowedMentions: { parse: [] },
	};
	await destination.send(post).catch((error: unknown) => {
		client.logger.error(
			{ err: toError(error), guildId: ticket.guildId, ticketId: ticket.ticketId },
			"[TICKET] A closed ticket's transcript could not be posted, so the ticket closed without it.",
		);
	});
}

/** Who may open a hosted transcript, as one sentence's subject. */
export function readersOf(settings: Pick<TranscriptSettings, "openerCanView" | "membersCanView">): string {
	const readers = [
		"Staff",
		settings.openerCanView ? "the person who opened it" : null,
		settings.membersCanView ? "people added to it" : null,
	].filter((who) => who !== null);
	return readers.length === 1 ? "Only staff" : inWords.format(readers);
}

/** The transcript as a file, or none when the channel can no longer be read, which must not keep the ticket open. */
async function fileCopy(
	client: TestifyClient,
	channel: TextChannel,
	ticket: TicketRecord,
): Promise<AttachmentBuilder[]> {
	try {
		return [await drawFile(channel, `ticket-${ticket.ticketId}`)];
	} catch (error) {
		client.logger.error(
			{ err: toError(error), guildId: ticket.guildId, ticketId: ticket.ticketId },
			"[TICKET] A transcript could not be read, so the ticket closed without one.",
		);
		return [];
	}
}

/** Ticket channels being closed, so a second press of Close or a close from the dashboard cannot file it twice. */
const closing = new Set<string>();

export function ticketClosing(channelId: string): boolean {
	return closing.has(channelId);
}

/** Files the transcript, forgets the ticket, and deletes its channel after a pause so the closing note can be read. */
export async function closeTicket(
	client: TestifyClient,
	setup: TicketSetupRecord,
	ticket: TicketRecord,
	channel: TextChannel,
	closedBy: User,
): Promise<void> {
	if (closing.has(channel.id)) throw new UserFacingError(strings.ticket.alreadyClosing);
	closing.add(channel.id);
	try {
		await fileTranscript(client, setup, ticket, channel, closedBy);
		await deleteTicket(channel.id);
	} finally {
		closing.delete(channel.id);
	}

	client.timers.after(`ticket:${channel.id}`, TICKET.closeDelayMs, async () => {
		await channel.delete(`Ticket closed by ${closedBy.username}`).catch((error: unknown) => {
			if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownChannel) return;
			client.logger.warn(
				{ err: toError(error), guildId: channel.guild.id, channelId: channel.id },
				"[TICKETS] A closed ticket's channel could not be deleted. Give the bot Manage Channels, and delete the channel by hand.",
			);
		});
	});
}
