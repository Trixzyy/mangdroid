import { createHash } from "node:crypto";
import mongoose, { type Model } from "mongoose";
import { DURABLE, moneyDay } from "@database/economyBook.util";
import { Bounty } from "@database/models/bounty.schema";
import { Economy } from "@database/models/economy.schema";
import { EconomyClosureEntry } from "@database/models/economyClosure.schema";
import { MoneyDay, type Wealth } from "@database/models/economyDay.schema";
import { EconomyLock } from "@database/models/economyLock.schema";
import { EconomyOpeningEntry } from "@database/models/economyOpening.schema";
import { Heist } from "@database/models/heist.schema";
import { Lottery } from "@database/models/lottery.schema";
import { MangoStashEntry } from "@database/models/mangoStash.schema";
import { ServerGoalEntry } from "@database/models/serverGoal.schema";
import { TownContractEntry } from "@database/models/townContract.schema";
import {
	accountHolder,
	bountyHolder,
	flushWaiting,
	forgetFinishedBatches,
	heistHolder,
	type Holder,
	lotteryHolder,
	openDay,
	stashHolder,
} from "@database/repositories/economyDayRepository";
import { compareReading, readWealth } from "@database/repositories/economySnapshotRepository";
import { RETIRED_CASINO } from "@database/repositories/retiredCasinoRepository";

/**
 * The parts of `npm run economy:reset`, for a stopped bot and one server. The order they go in, and why none of it is
 * safe beside a running bot, is in `docs/conventions/decisions/economy-reset.md`.
 */

type Document = mongoose.mongo.BSON.Document;
const { EJSON } = mongoose.mongo.BSON;

const nameOf = (model: unknown): string => (model as Model<unknown>).collection.collectionName;

/** Emptied for the server, in the order the counts are shown. */
export const RESET_COLLECTIONS: readonly string[] = [
	Economy,
	EconomyClosureEntry,
	Heist,
	Bounty,
	MangoStashEntry,
	ServerGoalEntry,
	TownContractEntry,
]
	.map(nameOf)
	.concat(RETIRED_CASINO);

/** Kept with its price, channel and schedule, and its pool put back to what each draw starts from. */
export const LOTTERY_COLLECTION = nameOf(Lottery);

/** When this server started again and who was here before, written by a reset and by nothing else. */
export const OPENING_COLLECTION = nameOf(EconomyOpeningEntry);

/** Everything a reset changes, and so everything it saves first. */
export const SAVED_COLLECTIONS: readonly string[] = [...RESET_COLLECTIONS, LOTTERY_COLLECTION, OPENING_COLLECTION];

function collection(name: string): mongoose.mongo.Collection {
	const { db } = mongoose.connection;
	if (db === undefined) throw new Error("There is no database connection.");
	return db.collection(name);
}

export interface ResetPlan {
	/** How many records each collection holds for this server, and for all the others. */
	counts: { name: string; here: number; elsewhere: number }[];
	/** What the members of this server have now, all of it gone afterwards. */
	wealth: Wealth;
	/** A lottery that is kept, and what its pool goes back to. */
	lottery: { pool: number; base: number; entries: number } | null;
}

/** Only reads. */
export async function planReset(guildId: string): Promise<ResetPlan> {
	const counts = await Promise.all(
		SAVED_COLLECTIONS.map(async (name) => ({
			name,
			here: await collection(name).countDocuments({ guildId }),
			elsewhere: await collection(name).countDocuments({ guildId: { $ne: guildId } }),
		})),
	);
	const lottery = await Lottery.findOne({ guildId, closing: { $ne: true } })
		.lean()
		.exec();
	return {
		counts,
		wealth: (await readWealth(guildId, moneyDay())).closing,
		lottery:
			lottery === null
				? null
				: { pool: lottery.prizePool, base: lottery.basePrizePool, entries: lottery.entries.length },
	};
}

/** One value for everything the other servers have in the collections a reset touches, which it must leave the same. */
export async function fingerprintElsewhere(guildId: string): Promise<string> {
	const hash = createHash("sha256");
	for (const name of SAVED_COLLECTIONS) {
		hash.update(name);
		const others = collection(name)
			.find({ guildId: { $ne: guildId } })
			.sort({ _id: 1 });
		for await (const record of others) hash.update(EJSON.stringify(record, { relaxed: false }));
	}
	return hash.digest("hex");
}

export async function lastHeartbeat(): Promise<Date | null> {
	const [beat] = await collection("statussamples").find().sort({ at: -1 }).limit(1).toArray();
	return beat?.at instanceof Date ? beat.at : null;
}

/** Why the server's economy is shut, or null while it is open. */
export async function lockReason(guildId: string): Promise<string | null> {
	return (await EconomyLock.findOne({ guildId }).select("reason").lean().exec())?.reason ?? null;
}

export async function setLockReason(guildId: string, reason: string): Promise<void> {
	await EconomyLock.updateOne({ guildId }, { $set: { reason } }, DURABLE).exec();
}

/** Adds what is still waiting on this server's records to its days, which deleting the records would lose. */
export async function writeWaiting(guildId: string): Promise<void> {
	const waiting = { guildId, $or: [{ waiting: { $exists: true } }, { flushing: { $exists: true } }] };
	const accounts = await Economy.find(waiting).select("guildId userId").lean<{ guildId: string; userId: string }[]>();
	const bounties = await Bounty.find(waiting).select("guildId").lean<{ _id: unknown; guildId: string }[]>();
	const holders: Holder[] = [
		...accounts.map(accountHolder),
		...bounties.map(bountyHolder),
		heistHolder(guildId),
		lotteryHolder(guildId),
		stashHolder(guildId),
	];
	for (const holder of holders) await flushWaiting(holder);
	await forgetFinishedBatches();
}

/** What the count does not find in the books, or null for a server that was never counted. */
export async function unbookedIn(guildId: string): Promise<Wealth | null> {
	const today = moneyDay();
	return (await compareReading(guildId, today, await readWealth(guildId, today))).unreconciled;
}

/** Every record a reset changes, as text that `restoreLine` reads back exactly. */
export async function* savedLines(guildId: string): AsyncGenerator<string> {
	for (const name of SAVED_COLLECTIONS) {
		for await (const record of collection(name).find({ guildId }).sort({ _id: 1 })) {
			yield EJSON.stringify({ in: name, record }, { relaxed: false });
		}
	}
}

export interface SavedRecord {
	in: string;
	record: Document;
}

/** One collection's records out of a saved file, with their numbers as plain ones. */
export function recordsOf<T>(records: readonly SavedRecord[], model: "accounts" | "goals"): T[] {
	const name = nameOf(model === "accounts" ? Economy : ServerGoalEntry);
	return records
		.filter((saved) => saved.in === name)
		.map(({ record }) => EJSON.parse(EJSON.stringify(record, { relaxed: true })) as T);
}

/** Whoever had an account when the file was saved, which is who is remembered as having been here before. */
export function membersIn(records: readonly SavedRecord[]): string[] {
	return records
		.filter((saved) => saved.in === nameOf(Economy))
		.map(({ record }) => record.userId as unknown)
		.filter((id): id is string => typeof id === "string");
}

export function readSavedLine(line: string, guildId: string): SavedRecord {
	const saved = EJSON.parse(line, { relaxed: false }) as SavedRecord;
	if (!SAVED_COLLECTIONS.includes(saved.in) || saved.record.guildId !== guildId) {
		throw new Error("The saved file holds something that is not this server's economy.");
	}
	return saved;
}

/** Deletes this server's records, one collection at a time. Safe to repeat after a stop anywhere. */
export async function deleteEconomy(guildId: string): Promise<void> {
	for (const name of RESET_COLLECTIONS) await collection(name).deleteMany({ guildId }, DURABLE);
	await Lottery.deleteOne({ guildId, closing: true }, DURABLE).exec();
	await Lottery.updateOne(
		{ guildId },
		[
			{ $set: { prizePool: "$basePrizePool", entries: [], history: [] } },
			{ $unset: ["drawing", "waiting", "flushing", "unwritten", "owed", "settled", "mark"] },
		],
		{ updatePipeline: true, ...DURABLE },
	).exec();
}

/** Puts saved records back in place of whatever the server has now. Safe to repeat. */
export async function restoreEconomy(guildId: string, records: readonly SavedRecord[]): Promise<void> {
	for (const name of SAVED_COLLECTIONS) {
		await collection(name).deleteMany({ guildId }, DURABLE);
		const mine = records.filter((saved) => saved.in === name).map(({ record }) => record);
		if (mine.length > 0) await collection(name).insertMany(mine, DURABLE);
	}
}

/**
 * Books what went, or came back, as one closing entry, so the server's days do not show it as money nobody can explain.
 * It books whatever the count is off by, so a second run books nothing. `before` is what was already off, and stays so.
 */
export async function bookClosing(guildId: string, before: Wealth | null): Promise<void> {
	const now = await unbookedIn(guildId);
	if (now === null || before === null) return;
	const lines = {
		"sources.account-closed": now.liquid - before.liquid,
		"held.held-closed": now.held - before.held,
		"property.account-closed": now.property - before.property,
	};
	const $inc = Object.fromEntries(
		Object.entries(lines)
			.filter(([, amount]) => amount !== 0)
			.flatMap(([line, amount]) => [
				[`${line}.amount`, amount],
				[`${line}.count`, 1],
			]),
	);
	if (Object.keys($inc).length === 0) return;
	const { _id } = await openDay(MoneyDay, guildId, moneyDay());
	await MoneyDay.updateOne({ _id }, { $inc }, DURABLE).exec();
}

/** What a finished reset must find: nothing left, and a lottery with only its starting pool. */
export async function leftAfterReset(guildId: string): Promise<string[]> {
	const { counts, lottery } = await planReset(guildId);
	const left = counts
		.filter(({ name, here }) => RESET_COLLECTIONS.includes(name) && here > 0)
		.map(({ name, here }) => `${String(here)} in ${name}`);
	if (lottery !== null && (lottery.pool !== lottery.base || lottery.entries > 0)) left.push("the lottery's pool");
	return left;
}
