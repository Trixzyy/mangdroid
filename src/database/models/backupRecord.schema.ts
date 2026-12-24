import { model, Schema } from "mongoose";

/** How the last backup went. One record, written by `npm run db:backup`, which runs beside the bot and not inside it. */
export interface BackupRecord {
	key: "latest";
	at: Date;
	/** Why the last one failed, in words for the owner, or null when it worked. */
	problem: string | null;
	lastGoodAt: Date | null;
	bytes: number | null;
	/** Whether the last good one was put into an empty database and counted. */
	tested: boolean;
	/** Whether the last good one was also copied off the machine. */
	copiedAway: boolean;
	/** When the owners were last told that backups have stopped. */
	warnedAt: Date | null;
}

const backupRecordSchema = new Schema<BackupRecord>({
	key: { type: String, enum: ["latest"], required: true, unique: true },
	at: { type: Date, required: true },
	problem: { type: String, default: null },
	lastGoodAt: { type: Date, default: null },
	bytes: { type: Number, default: null },
	tested: { type: Boolean, default: false },
	copiedAway: { type: Boolean, default: false },
	warnedAt: { type: Date, default: null },
});

export const BackupRecords = model<BackupRecord>("backuprecord", backupRecordSchema);
