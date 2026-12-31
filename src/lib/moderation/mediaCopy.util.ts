import { type Guild, GuildPremiumTier, type Message } from "discord.js";
import { MINUTE_MS, SECOND_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { getAuditIgnored, getAuditMedia, setAuditMedia } from "@database/repositories/auditLogRepository";
import { readUpTo } from "@lib/canvas/canvas.util";
import { leavesOut } from "@lib/moderation/auditIgnore.util";
import { type HeldFile, MEGABYTE } from "@lib/moderation/mediaCache.util";
import { attachmentKind, type LoggedAttachment, loggedMessage } from "@lib/moderation/messageMedia.util";
import {
	AUDIT_MEDIA_DEFAULTS,
	auditMediaCovers,
	type AuditMediaResponse,
	type AuditMediaSettings,
} from "@testify/shared";

const DOWNLOAD_TIMEOUT_MS = 20 * SECOND_MS;
/** Only Discord's own file hosts, so a copy can never be pointed anywhere else. */
const CDN_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);

/** What a server may upload in one file, by boost level ([Discord's limits](https://support.discord.com/hc/en-us/articles/33694251638295)). */
export function uploadLimitMb(tier: GuildPremiumTier): number {
	if (tier === GuildPremiumTier.Tier3) return 100;
	return tier === GuildPremiumTier.Tier2 ? 50 : 10;
}

/** The attachments worth copying: a chosen kind, under the server's cap and what its log channel can take. */
export function filesToCopy(
	attachments: LoggedAttachment[],
	settings: AuditMediaSettings,
	uploadMb: number,
): LoggedAttachment[] {
	const limit = Math.min(settings.maxMb, uploadMb) * MEGABYTE;
	return attachments.filter((attachment) => {
		const kind = attachmentKind(attachment);
		return kind !== "file" && settings.kinds.includes(kind) && attachment.size <= limit;
	});
}

export function isDiscordFile(url: string): boolean {
	try {
		const parsed = new URL(url);
		return parsed.protocol === "https:" && CDN_HOSTS.has(parsed.hostname);
	} catch {
		return false;
	}
}

/** A file's bytes, counted as they arrive, or null; a redirect is refused like any other host. */
export async function downloadFile(url: string, limit: number): Promise<Buffer | null> {
	if (!isDiscordFile(url)) return null;
	try {
		const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS), redirect: "error" });
		if (!response.ok || Number(response.headers.get("content-length") ?? 0) > limit) return null;
		return await readUpTo(response, limit);
	} catch {
		return null;
	}
}

function ageRestricted(message: Message): boolean {
	const channel = message.channel;
	if ("nsfw" in channel) return channel.nsfw;
	return channel.isThread() && channel.parent !== null && "nsfw" in channel.parent ? channel.parent.nsfw : false;
}

/** Copies a new message's media into the cache, when its server asked for copies of that channel. */
export async function copyMessageMedia(client: TestifyClient, message: Message): Promise<void> {
	if (message.guild === null || message.author.bot || message.attachments.size === 0 || !client.auditMedia.open) return;
	const settings = await getAuditMedia(message.guild.id);
	if (settings === null || !auditMediaCovers(settings, message.channelId)) return;
	if (leavesOut((await getAuditIgnored(message.guild.id)) ?? [], message.guild, [message.channelId])) return;

	const wanted = filesToCopy(loggedMessage(message).attachments, settings, uploadLimitMb(message.guild.premiumTier));
	if (wanted.length === 0) return;

	const limit = Math.min(settings.maxMb, uploadLimitMb(message.guild.premiumTier)) * MEGABYTE;
	const copies = await Promise.all(
		wanted.map(async (attachment): Promise<HeldFile | null> => {
			const url = message.attachments.get(attachment.id)?.url;
			const data = url === undefined ? null : await downloadFile(url, limit);
			return data === null
				? null
				: { attachmentId: attachment.id, name: attachment.name, data, spoiler: attachment.spoiler };
		}),
	);
	const files = copies.filter((file): file is HeldFile => file !== null);
	if (files.length === 0) return;

	client.auditMedia.hold(message.id, {
		guildId: message.guild.id,
		authorId: message.author.id,
		adultOnly: ageRestricted(message),
		files,
		expiresAt: Date.now() + settings.keepMinutes * MINUTE_MS,
	});
}

/** Started without waiting, so a slow download never holds up the message handlers after it. */
export function startCopy(client: TestifyClient, message: Message): void {
	copyMessageMedia(client, message).catch((error: unknown) => {
		client.logger.debug({ err: toError(error), guildId: message.guildId }, "[AUDIT_MEDIA] Could not copy a file.");
	});
}

/** Saves a server's copy settings; null while it has no audit log. Turning copies off drops what is held. */
export async function applyAuditMedia(
	client: TestifyClient,
	guildId: string,
	settings: AuditMediaSettings,
): Promise<AuditMediaSettings | null> {
	const saved = await setAuditMedia(guildId, settings);
	if (!saved?.enabled) client.auditMedia.forgetGuild(guildId);
	return saved;
}

/** What the dashboard and the panel show: the settings, whether they can apply, and what the server can post. */
export async function readAuditMedia(client: TestifyClient, guild: Guild): Promise<AuditMediaResponse> {
	const stored = await getAuditMedia(guild.id);
	return {
		available: stored !== null,
		media: stored ?? AUDIT_MEDIA_DEFAULTS,
		uploadMb: uploadLimitMb(guild.premiumTier),
		hostAllows: client.auditMedia.open,
	};
}
