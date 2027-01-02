import {
	ModCaseCounter,
	ModCaseEntry,
	type ModCaseRecord,
	ModCaseSettings,
	type ModCaseSettingsRecord,
} from "@database/models/modCase.schema";

export type StoredCase = Omit<ModCaseRecord, "updatedAt">;

type CaseFields = Omit<ModCaseRecord, "guildId" | "number" | "createdAt" | "updatedAt">;

const CASE = "guildId number action userId username moderatorId moderatorName reason durationMs dm source createdAt";

/** One `$inc`, so two actions at once can never be given the same number. */
export async function nextCaseNumber(guildId: string): Promise<number> {
	const counter = await ModCaseCounter.findOneAndUpdate(
		{ guildId },
		{ $inc: { last: 1 } },
		{ upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
	)
		.lean<{ last: number }>()
		.exec();
	return counter.last;
}

export async function createCase(guildId: string, number: number, fields: CaseFields): Promise<StoredCase> {
	const row = await ModCaseEntry.create({ guildId, number, ...fields });
	const { updatedAt: _updatedAt, ...stored } = row.toObject<ModCaseRecord>();
	return stored;
}

export async function findCase(guildId: string, number: number): Promise<StoredCase | null> {
	return ModCaseEntry.findOne({ guildId, number }).select(CASE).lean<StoredCase>().exec();
}

/** Every case in a server, newest first, or one member's. */
export async function listCases(guildId: string, userId?: string): Promise<StoredCase[]> {
	return ModCaseEntry.find(userId === undefined ? { guildId } : { guildId, userId })
		.select(CASE)
		.sort({ number: -1 })
		.lean<StoredCase[]>()
		.exec();
}

/** When somebody was last timed out, kicked or banned here since `since`; a warning is read from the warnings instead. */
export async function lastPunished(guildId: string, userId: string, since: Date): Promise<Date | null> {
	const row = await ModCaseEntry.findOne(
		{ guildId, userId, action: { $in: ["timeout", "kick", "softban", "ban"] }, createdAt: { $gt: since } },
		{ createdAt: 1, _id: 0 },
	)
		.sort({ createdAt: -1 })
		.lean<{ createdAt: Date }>()
		.exec();
	return row?.createdAt ?? null;
}

type StoredCaseSettings = Pick<ModCaseSettingsRecord, "logChannelId" | "outside">;

export async function getCaseSettings(guildId: string): Promise<StoredCaseSettings | null> {
	return ModCaseSettings.findOne({ guildId }).select("logChannelId outside").lean<StoredCaseSettings>().exec();
}

/** A part left undefined keeps what is stored. */
export async function saveCaseSettings(
	guildId: string,
	change: { logChannelId?: string | null | undefined; outside?: boolean | undefined },
	updatedBy: string | null,
): Promise<void> {
	await ModCaseSettings.updateOne(
		{ guildId },
		{
			$set: {
				...(change.logChannelId === undefined ? {} : { logChannelId: change.logChannelId }),
				...(change.outside === undefined ? {} : { outside: change.outside }),
				updatedBy,
			},
		},
		{ upsert: true },
	).exec();
}

/** The log channel is a setting and goes with the bot; the cases and their numbering are records and stay, like warnings. */
export async function purgeCaseSettings(guildId: string): Promise<void> {
	await ModCaseSettings.deleteMany({ guildId }).exec();
}
