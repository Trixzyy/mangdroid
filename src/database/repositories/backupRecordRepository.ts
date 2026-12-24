import { type BackupRecord, BackupRecords } from "@database/models/backupRecord.schema";

export async function latestBackup(): Promise<BackupRecord | null> {
	return BackupRecords.findOne({ key: "latest" }).lean<BackupRecord>().exec();
}

/** True for the caller that may tell the owners now: nobody has since `since`, and only one of two callers gets it. */
export async function claimBackupWarning(since: Date, now = new Date()): Promise<boolean> {
	const { modifiedCount } = await BackupRecords.updateOne(
		{ key: "latest", $or: [{ warnedAt: null }, { warnedAt: { $lt: since } }] },
		{ $set: { warnedAt: now } },
	);
	return modifiedCount === 1;
}
