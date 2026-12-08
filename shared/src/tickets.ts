import { z } from "zod";
import { type Problem, problem } from "./problems";
import { plainLine, plainText } from "./text";

export const TICKET_LIMITS = { maxDescription: 1_000, maxButtonLabel: 40 } as const;

/** Hosted is a link to a page behind sign-in; file is the HTML attachment; both posts the two. */
export const TRANSCRIPT_MODES = ["hosted", "file", "both"] as const;
export type TranscriptMode = (typeof TRANSCRIPT_MODES)[number];

export const TRANSCRIPT_KEEP_DAYS = [30, 90, 180, 365] as const;
export type TranscriptKeepDays = (typeof TRANSCRIPT_KEEP_DAYS)[number];

export const TRANSCRIPT_LIMITS = {
	imageBytes: 8 * 1024 * 1024,
	totalImageBytes: 25 * 1024 * 1024,
	images: 200,
	/** Gzipped; MongoDB refuses a document past 16 MB, and the record carries more than the page. */
	pageBytes: 12 * 1024 * 1024,
	perPage: 25,
} as const;

export interface TranscriptSettings {
	mode: TranscriptMode;
	keepDays: TranscriptKeepDays;
	copyImages: boolean;
	openerCanView: boolean;
	membersCanView: boolean;
	dmOpener: boolean;
}

export const TRANSCRIPT_DEFAULTS: Omit<TranscriptSettings, "mode"> = {
	keepDays: 90,
	copyImages: true,
	openerCanView: true,
	membersCanView: false,
	dmOpener: false,
};

const snowflake = z.string().regex(/^\d{17,20}$/, "is not an ID");

export interface TicketSettings {
	enabled: boolean;
	panelChannelId: string | null;
	categoryId: string | null;
	transcriptChannelId: string | null;
	staffRoleId: string | null;
	description: string;
	buttonLabel: string;
	posted: boolean;
	openTickets: number;
	transcripts: TranscriptSettings;
	/** Hosted transcripts need the dashboard; without it every transcript is a file whatever is chosen. */
	canHost: boolean;
}

export const ticketPatch = z
	.object({
		panelChannelId: snowflake,
		categoryId: snowflake,
		transcriptChannelId: snowflake,
		staffRoleId: snowflake,
		description: plainText(1, TICKET_LIMITS.maxDescription),
		buttonLabel: plainLine(1, TICKET_LIMITS.maxButtonLabel),
		/** Posting is its own decision: choosing a channel must not drop a panel into it. */
		publish: z.boolean(),
		transcriptMode: z.enum(TRANSCRIPT_MODES),
		keepDays: z.literal(TRANSCRIPT_KEEP_DAYS),
		copyImages: z.boolean(),
		openerCanView: z.boolean(),
		membersCanView: z.boolean(),
		dmOpener: z.boolean(),
	})
	.partial();

export type TicketPatch = z.infer<typeof ticketPatch>;

interface TicketDestinations {
	panelChannelId: string | null;
	categoryId: string | null;
	transcriptChannelId: string | null;
	staffRoleId: string | null;
}

export function ticketMissing(draft: TicketDestinations): Problem[] {
	return [
		draft.panelChannelId === null ? problem("ticket.panelChannel") : null,
		draft.categoryId === null ? problem("ticket.category") : null,
		draft.transcriptChannelId === null ? problem("ticket.transcriptChannel") : null,
		draft.staffRoleId === null ? problem("ticket.staffRole") : null,
	].filter((missing) => missing !== null);
}

export function ticketBlocked(draft: TicketDestinations): Problem | null {
	return ticketMissing(draft)[0] ?? null;
}

export interface OpenTicket {
	channelId: string;
	/** Null once the channel has gone without the record noticing. */
	channelName: string | null;
	ticketId: string;
	ownerId: string;
	ownerName: string;
	claimedById: string | null;
	claimedByName: string | null;
	isLocked: boolean;
	openedAt: string;
}

export interface OpenTicketList {
	tickets: OpenTicket[];
	/** Closing asks for the ticket staff role, as the Close button does inside Discord. */
	canClose: boolean;
}

export const openTicketParams = z.object({
	guildId: z.string().regex(/^\d{17,20}$/, "must be a Discord ID"),
	channelId: z.string().regex(/^\d{17,20}$/, "must be a Discord ID"),
});

export interface TranscriptSummary {
	id: string;
	ticketId: string;
	ownerId: string;
	ownerName: string;
	closedById: string;
	closedByName: string;
	closedAt: string;
	expiresAt: string;
	bytes: number;
	imagesKept: number;
}

export interface TranscriptList {
	transcripts: TranscriptSummary[];
	total: number;
	page: number;
	pages: number;
}

export const transcriptListQuery = z.object({
	q: z.string().trim().max(100).optional(),
	page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export const transcriptParams = z.object({
	guildId: z.string().regex(/^\d{17,20}$/, "must be a Discord ID"),
	transcriptId: z.string().regex(/^[a-f0-9]{24}$/, "is not a transcript ID"),
});
