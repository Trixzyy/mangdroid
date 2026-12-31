import { ChannelType, type Guild, type GuildBasedChannel, type GuildMember } from "discord.js";
import { getAuditIgnored } from "@database/repositories/auditLogRepository";
import { readerSees } from "@lib/discord/channels.util";
import { type AuditIgnorableChannel, type AuditIgnoredResponse } from "@testify/shared";

export const IGNORABLE_TYPES = [
	ChannelType.GuildText,
	ChannelType.GuildAnnouncement,
	ChannelType.GuildVoice,
	ChannelType.GuildStageVoice,
	ChannelType.GuildForum,
	ChannelType.GuildMedia,
	ChannelType.GuildCategory,
];

const VOICE_TYPES = new Set<ChannelType>([ChannelType.GuildVoice, ChannelType.GuildStageVoice]);

/** A channel is ignored by its own id, by the channel its thread is in, or by the category above either. */
function isIgnored(ignored: readonly string[], guild: Guild, channelId: string): boolean {
	const channel = guild.channels.cache.get(channelId);
	const parent = channel?.parent ?? null;
	return [channelId, channel?.parentId, parent?.parentId].some((id) => typeof id === "string" && ignored.includes(id));
}

/** Whether an entry happened only in ignored channels; a move out of one into a watched channel is still logged. */
export function leavesOut(ignored: readonly string[], guild: Guild, channelIds: readonly (string | null)[]): boolean {
	const named = channelIds.filter((id): id is string => id !== null);
	return ignored.length > 0 && named.length > 0 && named.every((id) => isIgnored(ignored, guild, id));
}

function position(channel: GuildBasedChannel): number {
	return "position" in channel ? channel.position : 0;
}

/** As Discord lists them: text above voice, each by position. */
function inOrder(a: GuildBasedChannel, b: GuildBasedChannel): number {
	return Number(VOICE_TYPES.has(a.type)) - Number(VOICE_TYPES.has(b.type)) || position(a) - position(b);
}

function ignorable(guild: Guild): GuildBasedChannel[] {
	return [...guild.channels.cache.values()].filter((channel) =>
		(IGNORABLE_TYPES as readonly ChannelType[]).includes(channel.type),
	);
}

/** The channels a reader could pick, those in no category first, then each category followed by what is in it. */
export function ignorableChannels(guild: Guild, reader: GuildMember | undefined): AuditIgnorableChannel[] {
	const seen = ignorable(guild).filter((channel) => readerSees(channel, reader));
	const isCategory = (channel: GuildBasedChannel): boolean => channel.type === ChannelType.GuildCategory;
	const categories = seen.filter(isCategory).sort((a, b) => position(a) - position(b));
	const headed = new Set(categories.map((category) => category.id));
	const channels = seen.filter((channel) => !isCategory(channel)).sort(inOrder);

	return [
		...channels.filter((channel) => channel.parentId === null || !headed.has(channel.parentId)),
		...categories.flatMap((category) => [category, ...channels.filter((each) => each.parentId === category.id)]),
	].map((channel) => ({
		id: channel.id,
		name: channel.name,
		category: isCategory(channel),
		parentId: channel.parentId,
	}));
}

/** The ignored channels still in the server, so one deleted since never takes up a place or fails a menu. */
export function stillThere(guild: Guild, channelIds: readonly string[]): string[] {
	return channelIds.filter((id) => guild.channels.cache.has(id));
}

export async function readAuditIgnored(guild: Guild, reader: GuildMember | undefined): Promise<AuditIgnoredResponse> {
	const stored = await getAuditIgnored(guild.id);
	const ignored = stillThere(guild, stored ?? []);
	const channels = ignorableChannels(guild, reader);
	const offered = new Set(channels.map((channel) => channel.id));
	const channelIds = ignored.filter((id) => offered.has(id));

	return { available: stored !== null, channelIds, hidden: ignored.length - channelIds.length, channels };
}

/** What a write leaves stored: the reader's list, and any ignored channel they cannot see. */
export async function withHiddenIgnored(
	guild: Guild,
	reader: GuildMember | undefined,
	channelIds: readonly string[],
): Promise<string[]> {
	const offered = new Set(ignorableChannels(guild, reader).map((channel) => channel.id));
	const kept = stillThere(guild, (await getAuditIgnored(guild.id)) ?? []).filter((id) => !offered.has(id));
	return [...new Set([...kept, ...channelIds.filter((id) => offered.has(id))])];
}

export function ignoringSummary(count: number): string {
	if (count === 0) return "The audit log watches every channel again";
	return `The audit log now ignores ${String(count)} ${count === 1 ? "channel or category" : "channels and categories"}`;
}
