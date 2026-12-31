import { type APIEmbedField, type ColorResolvable, type Guild } from "discord.js";
import { theme } from "@config/theme";
import { type TestifyClient } from "@core/client";
import { reportDatabaseTrouble } from "@core/databaseDown";
import { toError } from "@core/errors";
import { getAuditLogConfig } from "@database/repositories/auditLogRepository";
import { ageRestricted } from "@lib/discord/channels.util";
import { embed } from "@lib/discord/embeds.util";
import { leavesOut } from "@lib/moderation/auditIgnore.util";
import { type HeldFile, type HeldMessage } from "@lib/moderation/mediaCache.util";
import { AUDIT_EVENTS, AUDIT_MEDIA_LIMITS, type AuditEvent, auditIgnoredOf } from "@testify/shared";

/** The event list lives in `@testify/shared`, so the dashboard's checklist and this dispatch cannot drift. */
export { AUDIT_EVENTS, type AuditEvent };

/** The log's colour language: green appeared, red went, amber changed, dark red a moderator acted. */
const TONES = {
	created: theme.colours.success,
	restored: theme.colours.success,
	updated: theme.colours.warning,
	deleted: theme.colours.error,
	left: theme.colours.notice,
	moderated: theme.colours.severe,
} satisfies Record<string, ColorResolvable>;

type AuditTone = keyof typeof TONES;

export interface AuditEntry {
	event: AuditEvent;
	title: string;
	description?: string;
	fields?: APIEmbedField[];
	tone?: AuditTone;
	thumbnail?: string;
	/** Sent with the entry, such as a bulk delete's export. */
	files?: { name: string; data: Buffer }[];
	/** Copies of a deleted message's files, re-posted with the entry. */
	media?: HeldMessage | null;
	/** Where it happened, so a server can leave a channel out; an entry with none is always logged. */
	channelIds?: (string | null)[];
}

/** Discord shows a file as a spoiler by its name alone. */
function asPosted(file: HeldFile): { name: string; data: Buffer } {
	const name = file.spoiler && !file.name.startsWith("SPOILER_") ? `SPOILER_${file.name}` : file.name;
	return { name, data: file.data };
}

/** The files an entry carries, and a field saying why copies were held back from a log that is not age-restricted. */
export function entryFiles(
	entry: Pick<AuditEntry, "files" | "media">,
	logAgeRestricted: boolean,
): { files: { name: string; data: Buffer }[]; heldBack: APIEmbedField | null } {
	const own = entry.files ?? [];
	const media = entry.media ?? null;
	if (media === null) return { files: own, heldBack: null };
	if (media.adultOnly && !logAgeRestricted) {
		return {
			files: own,
			heldBack: {
				name: "Copies held back",
				value: `${String(media.files.length)} file(s) came from an age-restricted channel, so they are not re-posted in a log channel that is not age-restricted.`,
			},
		};
	}
	return { files: [...own, ...media.files.map(asPosted)].slice(0, AUDIT_MEDIA_LIMITS.filesPerEntry), heldBack: null };
}

function isEnabled(enabled: string[], event: AuditEvent): boolean {
	return enabled.includes("all") || enabled.includes(event);
}

/** Posts one audit entry, silently doing nothing when the guild has not opted in or there is nothing to report. */
export async function writeAuditLog(client: TestifyClient, guild: Guild, entry: AuditEntry | null): Promise<void> {
	if (entry === null) return;

	try {
		const config = await getAuditLogConfig(guild.id);
		if (!config || !isEnabled(config.enabledLogs, entry.event)) return;
		if (leavesOut(auditIgnoredOf(config.ignoredChannelIds), guild, entry.channelIds ?? [])) return;

		const channel = await client.channels.fetch(config.channelId).catch(() => null);
		if (!channel?.isTextBased() || !channel.isSendable()) return;

		const { files, heldBack } = entryFiles(entry, ageRestricted(channel));
		const fields = [...(entry.fields ?? []), ...(heldBack === null ? [] : [heldBack])];

		await channel.send({
			embeds: [
				embed({
					colour: entry.tone === undefined ? theme.colours.audit : TONES[entry.tone],
					icon: "clipboard",
					title: `${entry.title}`,
					...(entry.description !== undefined ? { description: entry.description } : {}),
					...(fields.length > 0 ? { fields } : {}),
					...(entry.thumbnail !== undefined ? { thumbnail: entry.thumbnail } : {}),
					footer: entry.event,
				}),
			],
			...(files.length === 0 ? {} : { files: files.map((file) => ({ attachment: file.data, name: file.name })) }),
		});
	} catch (error) {
		if (reportDatabaseTrouble(client.logger, "AUDIT_LOG", error)) return;

		client.logger.warn(
			{ err: toError(error), guildId: guild.id },
			"[AUDIT_LOG] Could not write the audit log entry. Check the bot can post in the log channel.",
		);
	}
}
