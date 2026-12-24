import { Sticky, type StickyMessage } from "@database/models/sticky.schema";
import { ReadCache } from "@database/readCache.util";

/** The channels that have a sticky, so a message anywhere else asks the database nothing. */
const channels = new ReadCache<string[]>();

const UPSERT = {
	upsert: true as const,
	returnDocument: "after" as const,
	lean: true as const,
	setDefaultsOnInsert: true as const,
};

export async function listSticky(guildId: string): Promise<StickyMessage[]> {
	return Sticky.find({ guildId }).lean<StickyMessage[]>().exec();
}

/** Asked on every message, before its count is moved. */
export async function hasSticky(guildId: string, channelId: string): Promise<boolean> {
	const held = await channels.read(guildId, async () => (await listSticky(guildId)).map((sticky) => sticky.channelId));
	return held.includes(channelId);
}

export async function setSticky(
	guildId: string,
	channelId: string,
	message: string,
	cap: number,
): Promise<StickyMessage> {
	try {
		return (await Sticky.findOneAndUpdate(
			{ guildId, channelId },
			{ $set: { message, cap }, $setOnInsert: { count: 0, lastMessageId: null } },
			UPSERT,
		).exec()) as StickyMessage;
	} finally {
		channels.forget(guildId);
	}
}

export async function removeSticky(guildId: string, channelId: string): Promise<StickyMessage | null> {
	const removed = await Sticky.findOneAndDelete({ guildId, channelId }).lean<StickyMessage>().exec();
	channels.forget(guildId);
	return removed;
}

/** Claims the "time to repost" transition atomically so the sticky cannot double-post. */
export async function bumpSticky(guildId: string, channelId: string): Promise<StickyMessage | null> {
	const record = await Sticky.findOneAndUpdate(
		{ guildId, channelId },
		{ $inc: { count: 1 } },
		{ returnDocument: "after", lean: true },
	)
		.lean<StickyMessage>()
		.exec();

	if (!record || record.count < record.cap) return null;

	return Sticky.findOneAndUpdate(
		{ guildId, channelId, count: { $gte: record.cap } },
		{ $set: { count: 0 } },
		{ returnDocument: "after", lean: true },
	)
		.lean<StickyMessage>()
		.exec();
}

/** Returns the sticky as it was before the swap. */
export async function swapStickyMessageId(
	guildId: string,
	channelId: string,
	messageId: string,
): Promise<StickyMessage | null> {
	return Sticky.findOneAndUpdate(
		{ guildId, channelId },
		{ $set: { lastMessageId: messageId } },
		{ returnDocument: "before", lean: true },
	)
		.lean<StickyMessage>()
		.exec();
}

export async function purgeSticky(guildId: string): Promise<void> {
	await Sticky.deleteMany({ guildId }).exec();
	channels.forget(guildId);
}

export function clearStickyCache(): void {
	channels.clear();
}
