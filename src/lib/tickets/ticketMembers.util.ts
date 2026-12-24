import {
	type Guild,
	type GuildMember,
	type MessageCreateOptions,
	type Role,
	type TextChannel,
	type User,
} from "discord.js";
import { TICKET } from "@config/constants";
import { customId } from "@core/button";
import { type TestifyClient } from "@core/client";
import { toError, UserFacingError } from "@core/errors";
import { type TicketRecord, type TicketSetupRecord } from "@database/models/tickets.schema";
import {
	addTicketMember,
	addTicketRole,
	getTicketByChannel,
	getTicketSetup,
	removeTicketMember,
	removeTicketRole,
} from "@database/repositories/ticketRepository";
import { mentionableSelect, row } from "@lib/discord/components.util";
import { embed } from "@lib/discord/embeds.util";
import { escapeMarkdown } from "@lib/format/format.util";
import { TICKET_ID } from "@lib/tickets/tickets.constants";

/** Who is on a ticket beyond its opener and the staff role, and the rules for changing that. */

const ACCESS = { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true } as const;

export interface TicketPeople {
	userIds: string[];
	roleIds: string[];
}

export interface PeopleChange {
	addUsers?: User[];
	removeUserIds?: string[];
	addRoles?: Role[];
	removeRoleIds?: string[];
}

export interface PeopleOutcome {
	ticket: TicketRecord;
	added: string[];
	removed: string[];
	refused: string[];
}

/** The ticket a command was run in, for somebody holding its staff role; refuses anywhere else or anybody else. */
export async function ticketForStaff(
	guild: Guild,
	channelId: string | null,
	member: GuildMember,
): Promise<{ setup: TicketSetupRecord; ticket: TicketRecord }> {
	const setup = await getTicketSetup(guild.id, { evenIfOff: true });
	if (!setup) throw new UserFacingError("Tickets are not set up in this server.");

	const ticket = channelId === null ? null : await getTicketByChannel(channelId);
	if (!ticket) throw new UserFacingError("Run this inside a ticket channel.");

	if (!member.roles.cache.has(setup.handlerRoleId)) {
		throw new UserFacingError(`Only <@&${setup.handlerRoleId}> can change who is on a ticket.`);
	}
	return { setup, ticket };
}

/** The opener is stored in `memberIds` too, so they are taken out here. */
export function addedTo(ticket: TicketRecord): TicketPeople {
	return {
		userIds: ticket.memberIds.filter((id) => id !== ticket.ownerId),
		roleIds: ticket.roleIds ?? [],
	};
}

export function onTicketLine(ticket: TicketRecord, setup: Pick<TicketSetupRecord, "handlerRoleId">): string {
	const { userIds, roleIds } = addedTo(ticket);
	const names = [
		`<@${ticket.ownerId}>`,
		`<@&${setup.handlerRoleId}>`,
		...userIds.map((id) => `<@${id}>`),
		...roleIds.map((id) => `<@&${id}>`),
	];
	return `**On this ticket:** ${names.join(", ")}`;
}

/** Why a role cannot be let into a ticket, or null when it can. */
export function ticketRoleProblem(role: Role, actor: GuildMember, guild: Guild): string | null {
	if (role.id === guild.id) return "@everyone cannot be added to a ticket.";
	if (role.managed) return `${escapeMarkdown(role.name)} belongs to an app, so it cannot be added to a ticket.`;
	if (actor.id !== guild.ownerId && role.position >= actor.roles.highest.position) {
		return `${escapeMarkdown(role.name)} sits at or above your own highest role, so you cannot add it to a ticket.`;
	}
	return null;
}

/** What a mentionable select's picks change, measured against who is on the ticket now. */
export function changeFromPicks(
	ticket: TicketRecord,
	setup: Pick<TicketSetupRecord, "handlerRoleId">,
	pickedUsers: User[],
	pickedRoles: Role[],
): PeopleChange {
	const now = addedTo(ticket);
	const userIds = new Set(pickedUsers.map((user) => user.id));
	const roleIds = new Set(pickedRoles.map((role) => role.id));

	return {
		addUsers: pickedUsers.filter((user) => user.id !== ticket.ownerId && !now.userIds.includes(user.id)),
		removeUserIds: now.userIds.filter((id) => !userIds.has(id)),
		addRoles: pickedRoles.filter((role) => role.id !== setup.handlerRoleId && !now.roleIds.includes(role.id)),
		removeRoleIds: now.roleIds.filter((id) => !roleIds.has(id)),
	};
}

/** Applies each part on its own, so one refused pick never undoes the rest; a Discord refusal is reported, not thrown. */
export async function changeTicketPeople(
	channel: TextChannel,
	ticket: TicketRecord,
	setup: Pick<TicketSetupRecord, "handlerRoleId">,
	actor: GuildMember,
	change: PeopleChange,
): Promise<PeopleOutcome> {
	const added: string[] = [];
	const removed: string[] = [];
	const refused: string[] = [];
	const now = addedTo(ticket);
	let room = TICKET.maxAdded - now.userIds.length - now.roleIds.length;

	const attempt = async (label: string, work: () => Promise<unknown>): Promise<boolean> => {
		try {
			await work();
			return true;
		} catch (error) {
			(channel.client as TestifyClient).logger.debug(
				{ err: toError(error) },
				"[TICKET] Discord refused a change to who is on a ticket.",
			);
			refused.push(`I could not change ${label}'s access to this channel.`);
			return false;
		}
	};

	for (const id of change.removeUserIds ?? []) {
		if (id === ticket.ownerId) {
			refused.push(`<@${id}> opened this ticket, so they stay on it.`);
			continue;
		}
		if (!now.userIds.includes(id)) continue;
		const label = `<@${id}>`;
		if (await attempt(label, () => channel.permissionOverwrites.delete(id))) {
			await removeTicketMember(channel.id, id);
			removed.push(label);
			room += 1;
		}
	}

	for (const id of change.removeRoleIds ?? []) {
		if (id === setup.handlerRoleId) {
			refused.push(`<@&${id}> is the staff role, so it stays on every ticket.`);
			continue;
		}
		if (!now.roleIds.includes(id)) continue;
		const label = `<@&${id}>`;
		if (await attempt(label, () => channel.permissionOverwrites.delete(id))) {
			await removeTicketRole(channel.id, id);
			removed.push(label);
			room += 1;
		}
	}

	for (const user of change.addUsers ?? []) {
		if (user.id === ticket.ownerId || now.userIds.includes(user.id)) continue;
		const label = `<@${user.id}>`;
		if (user.bot) {
			refused.push(`${label} is a bot, so they cannot be added.`);
			continue;
		}
		if (room <= 0) {
			refused.push(`${label} was not added: a ticket holds at most ${TICKET.maxAdded} added people and roles.`);
			continue;
		}
		if (await attempt(label, () => channel.permissionOverwrites.edit(user.id, ACCESS))) {
			await addTicketMember(channel.id, user.id);
			added.push(label);
			room -= 1;
		}
	}

	for (const role of change.addRoles ?? []) {
		if (role.id === setup.handlerRoleId || now.roleIds.includes(role.id)) continue;
		const label = `<@&${role.id}>`;
		const problem = ticketRoleProblem(role, actor, channel.guild);
		if (problem !== null) {
			refused.push(problem);
			continue;
		}
		if (room <= 0) {
			refused.push(`${label} was not added: a ticket holds at most ${TICKET.maxAdded} added people and roles.`);
			continue;
		}
		if (await attempt(label, () => channel.permissionOverwrites.edit(role.id, ACCESS))) {
			await addTicketRole(channel.id, role.id);
			added.push(label);
			room -= 1;
		}
	}

	return { ticket: (await getTicketByChannel(channel.id)) ?? ticket, added, removed, refused };
}

/** One sentence per kind of result, then (unless the panel shows it already) who is on the ticket now. */
export function peopleOutcomeText(
	outcome: PeopleOutcome,
	setup: Pick<TicketSetupRecord, "handlerRoleId">,
	withLine = true,
): string {
	const lines: string[] = [];
	if (outcome.added.length > 0) lines.push(`Added ${outcome.added.join(", ")}.`);
	if (outcome.removed.length > 0) lines.push(`Removed ${outcome.removed.join(", ")}.`);
	lines.push(...outcome.refused);
	if (lines.length === 0) lines.push("Nothing changed.");
	if (withLine) lines.push("", onTicketLine(outcome.ticket, setup));
	return lines.join("\n");
}

/** The private Members panel: who is on the ticket, and a pre-ticked picker where unticking removes somebody. */
export function ticketPeoplePanel(
	ticket: TicketRecord,
	setup: Pick<TicketSetupRecord, "handlerRoleId">,
	note?: string,
): Pick<MessageCreateOptions, "embeds" | "components" | "allowedMentions"> {
	const { userIds, roleIds } = addedTo(ticket);
	const description = [
		note,
		onTicketLine(ticket, setup),
		"",
		"Pick people or roles to let them in. Untick somebody to take them off. The opener and the staff role always stay.",
	]
		.filter((line) => line !== undefined)
		.join("\n");

	return {
		embeds: [embed({ category: "tickets", icon: "community", title: "Who is on this ticket", description })],
		components: [
			row(
				mentionableSelect({
					id: customId(TICKET_ID, "people"),
					placeholder: "Search for a member or a role",
					minValues: 0,
					maxValues: TICKET.maxAdded,
					defaultUserIds: userIds,
					defaultRoleIds: roleIds,
				}),
			),
		],
		allowedMentions: { parse: [] },
	};
}
