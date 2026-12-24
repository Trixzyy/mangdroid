import { setTimeout as sleep } from "node:timers/promises";
import { AuditLogEvent, type Guild, type Message, type PartialMessage, PermissionFlagsBits } from "discord.js";
import { shownIn } from "@lib/discord/forwards.util";
import { escapeMarkdown, formatBytes, formatClock, truncate } from "@lib/format/format.util";

/** What a log reads of an attachment; discord.js's `Attachment` fits it. */
export interface LoggedAttachment {
	id: string;
	name: string;
	contentType: string | null;
	size: number;
	width: number | null;
	height: number | null;
	/** Seconds, and only on a voice message. */
	duration: number | null;
	spoiler: boolean;
}

export interface LoggedSticker {
	name: string;
	url: string;
}

export interface LoggedEmbed {
	url: string | null;
	title: string | null;
	data: { type?: string | undefined };
}

/** What a log reads of a message; a cached discord.js `Message` fits it once its collections are spread. */
export interface LoggedMessage {
	content: string | null;
	attachments: LoggedAttachment[];
	stickers: LoggedSticker[];
	embeds: LoggedEmbed[];
}

/** Reads what a log needs off a discord.js message; a partial one has empty collections, and its content is null. */
export function loggedMessage(message: Message | PartialMessage): LoggedMessage {
	const { content, attachments, stickers, embeds } = message.partial ? message : shownIn(message);
	return {
		content: message.partial ? null : content,
		attachments: attachments.map((attachment) => ({
			id: attachment.id,
			name: attachment.name,
			contentType: attachment.contentType,
			size: attachment.size,
			width: attachment.width,
			height: attachment.height,
			duration: attachment.duration,
			spoiler: attachment.spoiler,
		})),
		stickers: stickers.map((sticker) => ({ name: sticker.name, url: sticker.url })),
		embeds: embeds.map((item) => ({ url: item.url, title: item.title, data: { type: item.data.type } })),
	};
}

export type AttachmentKind = "voice" | "gif" | "image" | "video" | "audio" | "file";

const KIND_LABEL: Record<AttachmentKind, string> = {
	voice: "Voice message",
	gif: "GIF",
	image: "Image",
	video: "Video",
	audio: "Audio",
	file: "File",
};

/** Discord caps an embed field at 1,024 characters. */
const FIELD_MAX = 1_000;

export const NOT_CACHED = "*Not cached: it was sent before the bot last started, or too far back in a busy channel.*";

// One fixed host label at most before the domain, so this stays one pass over whatever somebody typed.
const GIF_LINK = /https?:\/\/(?:[a-z0-9-]+\.)?(?:tenor\.com|giphy\.com)\/\S+/giu;

export function attachmentKind(attachment: LoggedAttachment): AttachmentKind {
	if (attachment.duration !== null) return "voice";
	const type = attachment.contentType ?? "";
	if (type === "image/gif" || attachment.name.toLowerCase().endsWith(".gif")) return "gif";
	if (type.startsWith("image/")) return "image";
	if (type.startsWith("video/")) return "video";
	if (type.startsWith("audio/")) return "audio";
	return "file";
}

export function describeAttachment(attachment: LoggedAttachment): string {
	const kind = attachmentKind(attachment);
	const parts = [KIND_LABEL[kind]];
	if (kind === "voice" && attachment.duration !== null) parts.push(formatClock(attachment.duration * 1_000));
	parts.push(formatBytes(attachment.size));
	if (attachment.width !== null && attachment.height !== null && kind !== "voice") {
		parts.push(`${String(attachment.width)}×${String(attachment.height)}`);
	}
	if (attachment.spoiler) parts.push("spoiler");

	return kind === "voice" ? parts.join(" · ") : `\`${attachment.name.replaceAll("`", "'")}\` · ${parts.join(" · ")}`;
}

/** Joins lines up to a field's limit, and says how many did not fit. */
export function listField(lines: string[]): string {
	const kept: string[] = [];
	let length = 0;
	for (const [index, line] of lines.entries()) {
		const more = `…and ${String(lines.length - index)} more`;
		if (length + line.length + 1 > FIELD_MAX - more.length - 1) {
			kept.push(more);
			break;
		}
		kept.push(line);
		length += line.length + 1;
	}
	return kept.join("\n");
}

export function gifLinks(message: Pick<LoggedMessage, "content" | "embeds">): string[] {
	const links = new Set(message.content?.match(GIF_LINK) ?? []);
	for (const item of message.embeds) {
		if (item.data.type === "gifv" && item.url !== null) links.add(item.url);
	}
	return [...links];
}

/** Embeds other than a GIF's, named by what they link to. */
function otherEmbeds(message: LoggedMessage, gifs: string[]): string[] {
	return message.embeds
		.filter((item) => item.data.type !== "gifv" && (item.url === null || !gifs.includes(item.url)))
		.map((item) => {
			const name = item.title === null ? "Embed" : truncate(item.title, 80);
			return item.url === null ? name : `${name}: <${item.url}>`;
		});
}

/** The fields that say what a message held besides its text; none for a message with nothing else. */
export function mediaFields(message: LoggedMessage): { name: string; value: string }[] {
	const fields: { name: string; value: string }[] = [];
	if (message.attachments.length > 0) {
		fields.push({ name: "Attachments", value: listField(message.attachments.map(describeAttachment)) });
	}
	if (message.stickers.length > 0) {
		fields.push({
			name: "Stickers",
			value: listField(message.stickers.map((sticker) => `[${escapeMarkdown(sticker.name)}](${sticker.url})`)),
		});
	}
	const gifs = gifLinks(message);
	if (gifs.length > 0) fields.push({ name: "GIFs", value: listField(gifs.map((link) => `<${link}>`)) });
	const embeds = otherEmbeds(message, gifs);
	if (embeds.length > 0) fields.push({ name: "Embeds", value: listField(embeds) });
	return fields;
}

/** Attachments an edit took away, judged by id, since Discord keeps an attachment's id across edits. */
export function removedAttachments(before: LoggedAttachment[], after: LoggedAttachment[]): LoggedAttachment[] {
	const kept = new Set(after.map((attachment) => attachment.id));
	return before.filter((attachment) => !kept.has(attachment.id));
}

/** The text of a field showing a message's words, which Discord refuses empty. */
export function shownContent(content: string | null, max: number): string {
	if (content === null) return NOT_CACHED;
	return content === "" ? "*No text.*" : truncate(content, max);
}

export interface ExportedMessage {
	id: string;
	at: number;
	/** Null for a message the bot never had. */
	author: { id: string; username: string; bot: boolean } | null;
	message: LoggedMessage | null;
}

function stamp(at: number): string {
	return `${new Date(at).toISOString().slice(0, 19).replace("T", " ")} UTC`;
}

/** The text file a bulk delete is posted as, oldest first, holding what the bot had of each message. */
export function bulkExport(channelName: string, messages: ExportedMessage[], deletedAt: number): string {
	const sorted = [...messages].sort((a, b) => a.at - b.at);
	const missing = sorted.filter((entry) => entry.message === null).length;
	const lines = [
		`Bulk delete in #${channelName}, ${stamp(deletedAt)}`,
		`${String(sorted.length)} messages, ${String(missing)} not cached.`,
	];
	for (const entry of sorted) {
		lines.push("");
		if (entry.message === null || entry.author === null) {
			lines.push(`[${stamp(entry.at)}] Not cached (message ${entry.id})`);
			continue;
		}
		const who = `${entry.author.username} (${entry.author.id})${entry.author.bot ? " [bot]" : ""}`;
		lines.push(`[${stamp(entry.at)}] ${who}`);
		if (entry.message.content) lines.push(entry.message.content);
		for (const attachment of entry.message.attachments) {
			lines.push(`Attachment: ${attachment.name} (${formatBytes(attachment.size)})`);
		}
		for (const sticker of entry.message.stickers) lines.push(`Sticker: ${sticker.name}`);
		for (const link of gifLinks(entry.message)) {
			if (!entry.message.content?.includes(link)) lines.push(`GIF: ${link}`);
		}
	}
	return `${lines.join("\n")}\n`;
}

/** Discord writes the audit entry a moment after the delete reaches the bot. */
const BULK_RETRY_MS = 2_000;
/** An entry older than this is an earlier bulk delete in the same channel. */
const BULK_FRESH_MS = 30_000;

export type BulkDeleter = { kind: "known"; userId: string } | { kind: "unknown" } | { kind: "noAccess" };

interface DeleterOptions {
	wait?: (ms: number) => Promise<unknown>;
	now?: () => number;
}

/** Who deleted the messages, from the audit log, which needs View Audit Log. */
export async function findBulkDeleter(
	guild: Guild,
	channelId: string,
	{ wait = sleep, now = Date.now }: DeleterOptions = {},
): Promise<BulkDeleter> {
	if (guild.members.me?.permissions.has(PermissionFlagsBits.ViewAuditLog) !== true) return { kind: "noAccess" };

	for (const delay of [0, BULK_RETRY_MS]) {
		if (delay > 0) await wait(delay);
		const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MessageBulkDelete, limit: 5 }).catch(() => null);
		const entry = logs?.entries.find(
			(item) => item.targetId === channelId && now() - item.createdTimestamp < BULK_FRESH_MS,
		);
		if (entry?.executorId) return { kind: "known", userId: entry.executorId };
	}
	return { kind: "unknown" };
}

export function deleterText(deleter: BulkDeleter): string {
	if (deleter.kind === "known") return `<@${deleter.userId}>`;
	return deleter.kind === "noAccess" ? "Unknown (the bot needs View Audit Log to tell)" : "Unknown";
}
