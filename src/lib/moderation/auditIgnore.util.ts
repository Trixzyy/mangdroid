import { type Guild, type GuildMember } from "discord.js";
import { getAuditIgnored } from "@database/repositories/auditLogRepository";
import { isIgnoredChannel, keepHiddenIgnored, readIgnoredChannels } from "@lib/discord/ignoredChannels.util";
import { type AuditIgnoredResponse } from "@testify/shared";

/** Whether an entry happened only in ignored channels; a move out of one into a watched channel is still logged. */
export function leavesOut(ignored: readonly string[], guild: Guild, channelIds: readonly (string | null)[]): boolean {
	const named = channelIds.filter((id): id is string => id !== null);
	return (
		ignored.length > 0 &&
		named.length > 0 &&
		named.every((id) => isIgnoredChannel(ignored, guild.channels.cache.get(id) ?? { id }))
	);
}

export async function readAuditIgnored(guild: Guild, reader: GuildMember | undefined): Promise<AuditIgnoredResponse> {
	const stored = await getAuditIgnored(guild.id);
	return { available: stored !== null, ...readIgnoredChannels(guild, reader, stored ?? []) };
}

export async function withHiddenIgnored(
	guild: Guild,
	reader: GuildMember | undefined,
	channelIds: readonly string[],
): Promise<string[]> {
	return keepHiddenIgnored(guild, reader, (await getAuditIgnored(guild.id)) ?? [], channelIds);
}

export function ignoringSummary(count: number): string {
	if (count === 0) return "The audit log watches every channel again";
	return `The audit log now ignores ${String(count)} ${count === 1 ? "channel or category" : "channels and categories"}`;
}
