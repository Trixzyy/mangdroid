import { type APIEmbedField, ButtonStyle, type Guild, PermissionFlagsBits } from "discord.js";
import { customId } from "@core/button";
import { type TestifyClient } from "@core/client";
import { icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { type TicketSetupRecord } from "@database/models/tickets.schema";
import {
	countOpenTickets,
	getTicketSetup,
	saveTicketSetup,
	saveTranscriptSettings,
} from "@database/repositories/ticketRepository";
import { requireSendable } from "@lib/discord/channelPick.util";
import { button, row } from "@lib/discord/components.util";
import { embed } from "@lib/discord/embeds.util";
import { capitalise, yesNo } from "@lib/format/format.util";
import { problemText } from "@lib/format/problemText.util";
import { pingProblem } from "@lib/roles/roleReach.util";
import { TICKET_ID } from "@lib/tickets/tickets.constants";
import {
	TRANSCRIPT_DEFAULTS,
	TRANSCRIPT_KEEP_DAYS,
	TRANSCRIPT_MODES,
	type TicketPatch,
	type TicketSettings,
	type TranscriptSettings,
	ticketBlocked,
} from "@testify/shared";

const DEFAULT_DESCRIPTION = "Press the button below and we will be with you shortly.";
const DEFAULT_LABEL = "Create ticket";

/** `messageId` was added after the first records were written, so it is absent rather than null on those. */
type StoredTicketSetup = Omit<TicketSetupRecord, "messageId"> & { messageId?: string | null };

/** Older records store an unset destination as an empty string, which would otherwise count as chosen. */
const chosen = (id: string | undefined): string | null => (id === undefined || id === "" ? null : id);

/** A stored value no list offers reads as the default, so a hand-edited record cannot keep transcripts for ever. */
export function transcriptSettingsOf(setup: StoredTicketSetup | null, canHost: boolean): TranscriptSettings {
	const keepDays = TRANSCRIPT_KEEP_DAYS.find((days) => days === setup?.keepDays);
	const mode = TRANSCRIPT_MODES.find((choice) => choice === setup?.transcriptMode);
	return {
		mode: mode ?? (canHost ? "hosted" : "file"),
		keepDays: keepDays ?? TRANSCRIPT_DEFAULTS.keepDays,
		copyImages: setup?.copyImages ?? TRANSCRIPT_DEFAULTS.copyImages,
		openerCanView: setup?.openerCanView ?? TRANSCRIPT_DEFAULTS.openerCanView,
		membersCanView: setup?.membersCanView ?? TRANSCRIPT_DEFAULTS.membersCanView,
		dmOpener: setup?.dmOpener ?? TRANSCRIPT_DEFAULTS.dmOpener,
	};
}

/** What actually happens at close: a hosted page needs the dashboard, so without it every transcript is a file. */
export function transcriptDelivery(settings: TranscriptSettings, canHost: boolean): { hosted: boolean; file: boolean } {
	if (!canHost) return { hosted: false, file: true };
	return { hosted: settings.mode !== "file", file: settings.mode !== "hosted" };
}

/** Read loosely, because the overview asks this of every server and a guild from a partial cache can lack its client. */
export function canHostTranscripts(guild: Guild): boolean {
	const client = guild.client as unknown as Partial<TestifyClient> | undefined;
	return client?.env?.DASHBOARD_ENABLED === true;
}

export function normaliseTicketSetup(
	setup: StoredTicketSetup | null,
	openTickets = 0,
	canHost = false,
): TicketSettings {
	return {
		enabled: setup !== null && setup.enabled !== false,
		panelChannelId: chosen(setup?.channelId),
		categoryId: chosen(setup?.categoryId),
		transcriptChannelId: chosen(setup?.transcriptChannelId),
		staffRoleId: chosen(setup?.handlerRoleId),
		description: setup?.description ?? DEFAULT_DESCRIPTION,
		buttonLabel: setup?.buttonLabel ?? DEFAULT_LABEL,
		posted: (setup?.messageId ?? null) !== null,
		openTickets,
		transcripts: transcriptSettingsOf(setup, canHost),
		canHost,
	};
}

export async function readTickets(guild: Guild): Promise<TicketSettings> {
	const [setup, open] = await Promise.all([getTicketSetup(guild.id, { evenIfOff: true }), countOpenTickets(guild.id)]);

	return normaliseTicketSetup(setup, open, canHostTranscripts(guild));
}

/** Posts the panel, or edits the one already there, and answers with the message it left behind. */
export async function publishTicketPanel(
	guild: Guild,
	settings: TicketSettings,
	existingMessageId: string | null = null,
): Promise<string> {
	if (settings.panelChannelId === null) throw new UserFacingError("Choose a channel for the ticket panel first.");

	const channel = await requireSendable(guild, settings.panelChannelId, "en", [PermissionFlagsBits.EmbedLinks]);

	const payload = {
		embeds: [embed({ category: "tickets", title: "Need a hand?", description: settings.description })],
		components: [
			row(
				button({
					id: customId(TICKET_ID, "open"),
					label: settings.buttonLabel,
					icon: "ticket",
					style: ButtonStyle.Primary,
				}),
			),
		],
	};

	if (existingMessageId !== null) {
		const already = await channel.messages.fetch(existingMessageId).catch(() => null);
		if (already !== null) {
			await already.edit(payload);
			return already.id;
		}
	}

	return (await channel.send(payload)).id;
}

/** The staff role is pinged as each ticket opens, so it is one its chooser could ping, and never @everyone. */
export function staffRoleProblem(guild: Guild, roleId: string, mentionsEveryRole: boolean): string | null {
	if (roleId === guild.id) return "Pick a staff role rather than @everyone, or every member would see every ticket.";
	const role = guild.roles.cache.get(roleId);
	return role === undefined ? "That role is not in this server." : pingProblem(role, mentionsEveryRole);
}

/** Merges onto a fresh read, so two admins editing at once cannot overwrite each other's untouched fields. */
export async function applyTickets(
	guild: Guild,
	patch: TicketPatch,
	everyoneRoleId: string,
	mentionsEveryRole: boolean,
): Promise<{ settings: TicketSettings } | { problem: string }> {
	const current = await readTickets(guild);
	if (patch.staffRoleId !== undefined && patch.staffRoleId !== current.staffRoleId) {
		const problem = staffRoleProblem(guild, patch.staffRoleId, mentionsEveryRole);
		if (problem !== null) return { problem };
	}

	const next: TicketSettings = {
		...current,
		panelChannelId: patch.panelChannelId ?? current.panelChannelId,
		categoryId: patch.categoryId ?? current.categoryId,
		transcriptChannelId: patch.transcriptChannelId ?? current.transcriptChannelId,
		staffRoleId: patch.staffRoleId ?? current.staffRoleId,
		description: patch.description ?? current.description,
		buttonLabel: patch.buttonLabel ?? current.buttonLabel,
		transcripts: {
			mode: patch.transcriptMode ?? current.transcripts.mode,
			keepDays: patch.keepDays ?? current.transcripts.keepDays,
			copyImages: patch.copyImages ?? current.transcripts.copyImages,
			openerCanView: patch.openerCanView ?? current.transcripts.openerCanView,
			membersCanView: patch.membersCanView ?? current.transcripts.membersCanView,
			dmOpener: patch.dmOpener ?? current.transcripts.dmOpener,
		},
	};

	const problem = ticketBlocked(next);
	if (problem !== null) return { problem: problemText(problem) };

	// A panel posted in the old channel is not the panel in the new one, so its id cannot carry over.
	const moved = patch.panelChannelId !== undefined && patch.panelChannelId !== current.panelChannelId;
	const stored = await getTicketSetup(guild.id, { evenIfOff: true });
	const existing = moved ? null : (stored?.messageId ?? null);
	const messageId = patch.publish === true ? await publishTicketPanel(guild, next, existing) : existing;
	// Tickets somebody turned off stay off while their wording is edited, until the panel is posted again.
	const enabled = patch.publish === true || stored === null || current.enabled;

	await saveTicketSetup(guild.id, {
		channelId: next.panelChannelId ?? "",
		categoryId: next.categoryId ?? "",
		transcriptChannelId: next.transcriptChannelId ?? "",
		handlerRoleId: next.staffRoleId ?? "",
		everyoneRoleId,
		description: next.description,
		buttonLabel: next.buttonLabel,
		buttonEmoji: icon("ticket"),
		messageId,
		...storedTranscriptSettings(next.transcripts),
		enabled,
	});

	return { settings: { ...next, enabled, posted: messageId !== null } };
}

/** The record's own field names for the transcript settings. */
export function storedTranscriptSettings(
	settings: TranscriptSettings,
): Pick<
	TicketSetupRecord,
	"transcriptMode" | "keepDays" | "copyImages" | "openerCanView" | "membersCanView" | "dmOpener"
> {
	return {
		transcriptMode: settings.mode,
		keepDays: settings.keepDays,
		copyImages: settings.copyImages,
		openerCanView: settings.openerCanView,
		membersCanView: settings.membersCanView,
		dmOpener: settings.dmOpener,
	};
}

/** Changes only the transcript settings, merged onto a fresh read, for the command and the dashboard alike. */
export async function applyTranscriptSettings(
	guild: Guild,
	patch: Partial<TranscriptSettings>,
): Promise<TranscriptSettings> {
	const setup = await getTicketSetup(guild.id);
	if (!setup) throw new UserFacingError("Tickets are not set up yet. Run `/ticket setup` first.");

	const next = { ...transcriptSettingsOf(setup, canHostTranscripts(guild)), ...patch };
	await saveTranscriptSettings(guild.id, storedTranscriptSettings(next));
	return next;
}

/** The settings, each under its own label, saying plainly when the dashboard being off makes every transcript a file. */
export function transcriptSettingsFields(settings: TranscriptSettings, canHost: boolean): APIEmbedField[] {
	const how: Record<TranscriptSettings["mode"], string> = {
		hosted: "A link to a page behind Discord sign-in.",
		file: "An HTML file in the transcripts channel.",
		both: "A link and the HTML file. Anyone who can read the transcripts channel can open the file.",
	};
	const readers = [
		"staff",
		settings.openerCanView ? "the opener" : null,
		settings.membersCanView ? "people added" : null,
	]
		.filter((who) => who !== null)
		.join(", ");

	return [
		{
			name: "Transcripts are kept as",
			value: how[settings.mode] + (canHost ? "" : "\n-# The dashboard is off, so every transcript is a file for now."),
		},
		{ name: "Kept for", value: `${String(settings.keepDays)} days`, inline: true },
		{ name: "Images copied", value: yesNo(settings.copyImages), inline: true },
		{ name: "Opener gets link", value: yesNo(settings.dmOpener), inline: true },
		{ name: "Who can read a linked one", value: capitalise(readers) },
	];
}
