import { type Types } from "mongoose";
import { DmLog } from "@database/models/moderation.schema";
import { Profile, type UserProfile } from "@database/models/profile.schema";

const UPSERT = {
	upsert: true as const,
	returnDocument: "after" as const,
	lean: true as const,
	setDefaultsOnInsert: true as const,
};

export async function getProfile(userId: string): Promise<UserProfile | null> {
	return Profile.findOne({ userId }).lean<UserProfile>().exec();
}

export async function saveProfile(
	userId: string,
	fields: Partial<Omit<UserProfile, "userId" | "createdAt" | "updatedAt">>,
): Promise<UserProfile> {
	return Profile.findOneAndUpdate({ userId }, { $set: fields }, UPSERT).exec() as Promise<UserProfile>;
}

export async function deleteProfile(userId: string): Promise<boolean> {
	return (await Profile.deleteOne({ userId }).exec()).deletedCount > 0;
}

export async function logDirectMessage(entry: {
	messageId: string;
	authorId: string;
	content: string;
	attachmentUrls: string[];
}): Promise<void> {
	await DmLog.updateOne(
		{ messageId: entry.messageId },
		{
			$set: {
				authorId: entry.authorId,
				content: entry.content,
				hasAttachments: entry.attachmentUrls.length > 0,
				attachmentUrls: entry.attachmentUrls,
			},
		},
		{ upsert: true, setDefaultsOnInsert: true },
	).exec();
}

export interface ShownDirectMessage {
	authorId: string;
	content: string;
	attachmentUrls: string[];
	createdAt: Date;
}

/** A record as stored: an older version wrote `timestamp` rather than `createdAt`, and may have left out the rest. */
export interface DirectMessageRecord extends Partial<Omit<ShownDirectMessage, "authorId">> {
	_id: Types.ObjectId;
	authorId: string;
	timestamp?: unknown;
}

/** Every read goes through this, so a record an older version wrote reads like one written now. */
export function shownDirectMessage(record: DirectMessageRecord): ShownDirectMessage {
	const sentAt =
		record.createdAt instanceof Date
			? record.createdAt
			: record.timestamp instanceof Date
				? record.timestamp
				: record._id.getTimestamp();
	return {
		authorId: record.authorId,
		content: record.content ?? "",
		attachmentUrls: record.attachmentUrls ?? [],
		createdAt: sentAt,
	};
}

/** The direct message a log post was made from, looked up by the post. */
export async function findDirectMessage(messageId: string): Promise<ShownDirectMessage | null> {
	const found = await DmLog.findOne(
		{ messageId },
		{ authorId: 1, content: 1, attachmentUrls: 1, createdAt: 1, timestamp: 1 },
	)
		.lean<DirectMessageRecord>()
		.exec();
	return found === null ? null : shownDirectMessage(found);
}
