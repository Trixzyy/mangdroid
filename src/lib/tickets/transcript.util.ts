import { createHash, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { type ExportReturnType } from "discord-html-transcripts";
import { type TextChannel } from "discord.js";
import { imageSize } from "image-size";
import { DAY_MS } from "@config/constants";
import { type TicketTranscriptRecord } from "@database/models/ticketTranscript.schema";
import {
	listTranscripts,
	type NewTranscript,
	saveTranscript,
	type StoredImage,
} from "@database/repositories/ticketTranscriptRepository";
import { readUpTo } from "@lib/canvas/canvas.util";
import { TRANSCRIPT_LIMITS, type TranscriptList, type TranscriptSettings } from "@testify/shared";

/** Hosted transcripts: the page, the images it keeps, the link's token and who may read it. */

/** Stands in for `/t/<token>/m/` in the stored page, so the database never holds a working link. */
export const MEDIA_PLACEHOLDER = "__testify_transcript_media__/";

export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{22}$/;

const IMAGE_TIMEOUT_MS = 10_000;
const PARALLEL_IMAGES = 4;

/** Only attachments expire off Discord's CDN; avatars, emoji and the server's icon stay where they are. */
const ATTACHMENT_LINK =
	/https:\/\/(?:cdn\.discordapp\.com|media\.discordapp\.net)\/(?:ephemeral-)?attachments\/[^"'\s<>()]+/g;

const CONTENT_TYPES: Readonly<Record<string, string>> = {
	png: "image/png",
	jpg: "image/jpeg",
	webp: "image/webp",
	gif: "image/gif",
};

/** 128 random bits in base64url: 22 characters. */
export function newTranscriptToken(): string {
	return randomBytes(16).toString("base64url");
}

export function transcriptTokenHash(token: string): string {
	return createHash("sha256").update(token).digest("hex");
}

/** Each attachment link in the page once, in order, as written in its HTML attribute. */
export function attachmentLinks(html: string): string[] {
	return [...new Set(html.match(ATTACHMENT_LINK) ?? [])];
}

/** The content type an image's own header names, or null for anything that is not a picture we keep. */
export function imageType(bytes: Uint8Array): string | null {
	try {
		return CONTENT_TYPES[imageSize(bytes).type ?? ""] ?? null;
	} catch {
		return null;
	}
}

/** Discord's CDN only, `https` only, no redirect, and the body counted as it arrives. */
export async function fetchTranscriptImage(url: string): Promise<Buffer | null> {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return null;
	}
	if (parsed.protocol !== "https:" || !["cdn.discordapp.com", "media.discordapp.net"].includes(parsed.hostname)) {
		return null;
	}

	try {
		const response = await fetch(parsed, { signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS), redirect: "error" });
		if (!response.ok || Number(response.headers.get("content-length") ?? 0) > TRANSCRIPT_LIMITS.imageBytes) return null;
		return await readUpTo(response, TRANSCRIPT_LIMITS.imageBytes);
	} catch {
		return null;
	}
}

/** Copies what fits the caps and points the page at the copies; anything else keeps its Discord link. */
export async function copyImages(
	html: string,
	fetchImage: (url: string) => Promise<Buffer | null> = fetchTranscriptImage,
): Promise<{ html: string; images: StoredImage[] }> {
	const links = attachmentLinks(html).slice(0, TRANSCRIPT_LIMITS.images);
	const images: StoredImage[] = [];
	let total = 0;
	let page = html;

	for (let start = 0; start < links.length; start += PARALLEL_IMAGES) {
		const batch = links.slice(start, start + PARALLEL_IMAGES);
		const fetched = await Promise.all(batch.map((link) => fetchImage(link.replaceAll("&amp;", "&"))));

		batch.forEach((link, offset) => {
			const data = fetched[offset];
			const contentType = data === null || data === undefined ? null : imageType(data);
			if (data === null || data === undefined || contentType === null) return;
			if (total + data.length > TRANSCRIPT_LIMITS.totalImageBytes) return;

			total += data.length;
			const index = images.length;
			images.push({ index, contentType, data });
			page = page.replaceAll(link, `${MEDIA_PLACEHOLDER}${String(index)}`);
		});
	}

	return { html: page, images };
}

/** Rendered on the server, so the page needs no script; the library's two inline ones are stopped by the sandbox. */
export async function renderTranscriptPage(channel: TextChannel): Promise<string> {
	// Loaded on first use: the renderer takes half a second to load, and only a closing ticket needs it.
	const { createTranscript } = await import("discord-html-transcripts");
	return createTranscript(channel, {
		returnType: "string" as ExportReturnType.String,
		hydrate: true,
		poweredBy: false,
		saveImages: false,
		limit: -1,
	});
}

export interface HostingInput {
	channel: TextChannel;
	settings: Pick<TranscriptSettings, "copyImages" | "keepDays">;
	record: Omit<NewTranscript, "tokenHash" | "page" | "bytes" | "imagesKept" | "expiresAt" | "closedAt">;
	now?: Date;
}

/** Stores the closing ticket's page and answers with the link's token, or null when it is too large to keep. */
export async function hostTranscript(
	input: HostingInput,
	render: (channel: TextChannel) => Promise<string> = renderTranscriptPage,
	fetchImage?: (url: string) => Promise<Buffer | null>,
): Promise<string | null> {
	const rendered = await render(input.channel);
	const { html, images } = input.settings.copyImages
		? await copyImages(rendered, fetchImage)
		: { html: rendered, images: [] };

	const page = gzipSync(html);
	if (page.length > TRANSCRIPT_LIMITS.pageBytes) return null;

	const now = input.now ?? new Date();
	const token = newTranscriptToken();
	await saveTranscript(
		{
			...input.record,
			tokenHash: transcriptTokenHash(token),
			page,
			bytes: page.length + images.reduce((sum, image) => sum + image.data.length, 0),
			imagesKept: images.length,
			closedAt: now,
			expiresAt: new Date(now.getTime() + input.settings.keepDays * DAY_MS),
		},
		images,
	);
	return token;
}

/** The stored page with its images pointed at `mediaBase`, which ends in a slash. */
export function pageFor(transcript: Pick<TicketTranscriptRecord, "page">, mediaBase: string): string {
	return gunzipSync(transcript.page).toString("utf8").replaceAll(MEDIA_PLACEHOLDER, mediaBase);
}

export interface TranscriptReader {
	userId: string;
	managesServer: boolean;
	roleIds: ReadonlySet<string>;
}

/** Checked live on every open; a reader must still be in the server, and owning the bot is not on the list. */
export function mayReadTranscript(
	transcript: Pick<TicketTranscriptRecord, "ownerId" | "memberIds" | "roleIds" | "handlerRoleId">,
	settings: Pick<TranscriptSettings, "openerCanView" | "membersCanView">,
	reader: TranscriptReader | null,
	staffRoleId: string | null,
): boolean {
	if (reader === null) return false;
	if (reader.managesServer) return true;
	if (reader.roleIds.has(transcript.handlerRoleId)) return true;
	if (staffRoleId !== null && reader.roleIds.has(staffRoleId)) return true;
	if (settings.openerCanView && reader.userId === transcript.ownerId) return true;
	if (settings.membersCanView) {
		return transcript.memberIds.includes(reader.userId) || transcript.roleIds.some((id) => reader.roleIds.has(id));
	}
	return false;
}

export async function readTranscriptList(
	guildId: string,
	search: string | undefined,
	page: number,
): Promise<TranscriptList> {
	const { rows, total } = await listTranscripts(guildId, search, page, TRANSCRIPT_LIMITS.perPage);
	return {
		transcripts: rows.map((row) => ({
			id: row._id.toString(),
			ticketId: row.ticketId,
			ownerId: row.ownerId,
			ownerName: row.ownerName,
			closedById: row.closedById,
			closedByName: row.closedByName,
			closedAt: row.closedAt.toISOString(),
			expiresAt: row.expiresAt.toISOString(),
			bytes: row.bytes,
			imagesKept: row.imagesKept,
		})),
		total,
		page,
		pages: Math.max(1, Math.ceil(total / TRANSCRIPT_LIMITS.perPage)),
	};
}
