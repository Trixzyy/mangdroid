import { model, Schema } from "mongoose";

/** That one server's economy is shut for maintenance; see `docs/conventions/decisions/money-record.md`. */
interface EconomyLockRecord {
	guildId: string;
	reason: string;
	since: Date;
}

const economyLockSchema = new Schema<EconomyLockRecord>({
	guildId: { type: String, required: true, unique: true },
	reason: { type: String, required: true },
	since: { type: Date, required: true },
});

export const EconomyLock = model<EconomyLockRecord>("economylocks", economyLockSchema);
