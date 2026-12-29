import { UserFacingError } from "@core/errors";
import { Economy } from "@database/models/economy.schema";
import { EconomyLock } from "@database/models/economyLock.schema";

/**
 * Shuts one server's economy for maintenance. `docs/conventions/decisions/money-record.md` says what this does and does
 * not make safe: deleting a server's economy is for a stopped bot only.
 */

const QUIET = { timestamps: false } as const;

export const ECONOMY_SHUT = "The economy is closed for maintenance in this server. Nothing was changed.";

export async function economyLocked(guildId: string): Promise<boolean> {
	return (await EconomyLock.exists({ guildId }).exec()) !== null;
}

/**
 * For the start of a payout, which takes money out of a heist or a pot before it pays, and for telling somebody why a
 * change was refused. The change itself is refused by `OPEN` in its own update, never by this read.
 */
export async function refuseWhileLocked(guildId: string): Promise<void> {
	if (await economyLocked(guildId)) throw new UserFacingError(ECONOMY_SHUT);
}

export async function lockedGuilds(): Promise<string[]> {
	return EconomyLock.distinct("guildId").exec();
}

/**
 * The lock is written before the accounts are marked, and a new account is made shut and only opened after reading the
 * lock, so whichever comes second sees the other. Once this returns, no update to any balance here can match, however
 * long ago it was started.
 */
export async function lockEconomy(guildId: string, reason: string): Promise<void> {
	await EconomyLock.updateOne(
		{ guildId },
		{ $setOnInsert: { reason, since: new Date() } },
		{ upsert: true, writeConcern: { w: "majority" } },
	).exec();
	await Economy.updateMany(
		{ guildId, shut: { $in: [null, "opening"] } },
		{ $set: { shut: "locked" } },
		{ timestamps: false, writeConcern: { w: "majority" } },
	).exec();
}

/** The lock goes last, so an unlock cut short leaves the server shut and is simply run again. */
export async function unlockEconomy(guildId: string): Promise<void> {
	// One opened for a payout is let in only once that payout was looked at again, which the writer now does.
	const unused = { openedFor: { $exists: true } };
	await Economy.updateMany({ guildId, shut: "locked", ...unused }, { $set: { shut: "opening" } }, QUIET).exec();
	await Economy.updateMany({ guildId, shut: "locked" }, { $unset: { shut: 1 } }, QUIET).exec();
	await EconomyLock.deleteOne({ guildId }).exec();
	// Whoever was made in between met the lock and was left waiting for this.
	const waiting = { guildId, shut: "opening" as const, openedFor: { $exists: false } };
	await Economy.updateMany(waiting, { $unset: { shut: 1 } }, QUIET).exec();
}
