import { randomUUID } from "node:crypto";
import { type Model } from "mongoose";
import { type MoneySource } from "@config/moneySources";
import { isDuplicateKey } from "@database/duplicateKey.util";
import { DURABLE } from "@database/economyBook.util";
import { Economy, type EconomyAccount, type FlushingBatch, type WaitingTotals } from "@database/models/economy.schema";
import {
	ActivityDay,
	type ActivityDayRecord,
	MoneyDay,
	type MoneyDayRecord,
	type MoneySum,
} from "@database/models/economyDay.schema";

/**
 * Moves an account's waiting totals into the server's daily records, each batch exactly once. The rules that make it
 * so, and why none of them is a matter of time, are in `docs/conventions/decisions/money-record.md`.
 */

type AccountRef = Pick<EconomyAccount, "guildId" | "userId">;

const TRIES = 60;
/** Enough for any account in use; whatever is left waits for the next pass. */
const DAYS_A_PASS = 400;

const dayKey = (guildId: string, day: string): string => `${guildId}:${day}`;

type DayState = Pick<MoneyDayRecord, "_id" | "applied" | "mark">;

async function openDay<T extends DayState>(days: Model<T>, guildId: string, day: string): Promise<DayState> {
	const _id = dayKey(guildId, day);
	const read = (): Promise<DayState | null> =>
		days.findOne({ _id }).select("applied mark").read("primary").readConcern("majority").lean<DayState>().exec();

	const found = await read();
	if (found !== null) return found;
	try {
		await days
			.updateOne(
				{ _id },
				{ $setOnInsert: { guildId, day, applied: [], mark: randomUUID() } },
				{ upsert: true, ...DURABLE },
			)
			.exec();
	} catch (error) {
		if (!isDuplicateKey(error)) throw error;
	}
	const made = await read();
	if (made === null) throw new Error("A daily record vanished while it was being opened.");
	return made;
}

async function stillHeld(account: AccountRef, batch: string): Promise<boolean> {
	const held = await Economy.exists({ guildId: account.guildId, userId: account.userId, "flushing.batch": batch })
		.read("primary")
		.readConcern("majority")
		.exec();
	return held !== null;
}

/**
 * Adds a batch to one day record at most once, and answers false when somebody else has finished it. The day is read
 * before the account: a batch leaves `applied` only after its account let go of it, so one the account still holds
 * cannot have been added and forgotten by then, and one added since changed `mark`, which refuses this write.
 */
async function addOnce<T extends DayState>(
	days: Model<T>,
	account: AccountRef,
	{ batch, day }: FlushingBatch,
	$inc: Record<string, number>,
): Promise<boolean> {
	if (Object.keys($inc).length === 0) return true;
	for (let attempt = 0; attempt < TRIES; attempt += 1) {
		const record = await openDay(days, account.guildId, day);
		if (record.applied.includes(batch)) return true;
		if (!(await stillHeld(account, batch))) return false;
		const added = await days
			.updateOne(
				{ _id: record._id, mark: record.mark },
				{ $inc, $push: { applied: batch }, $set: { mark: randomUUID() } },
				DURABLE,
			)
			.exec();
		if (added.modifiedCount === 1) return true;
	}
	throw new Error("A daily record was too busy to add a batch to. The batch is kept and tried again.");
}

function moneyLines(totals: WaitingTotals): Record<string, number> {
	const $inc: Record<string, number> = {};
	for (const [source, sum] of Object.entries(totals.money ?? {}) as [MoneySource, MoneySum][]) {
		if (sum.count === 0 && sum.amount === 0) continue;
		$inc[`sources.${source}.amount`] = sum.amount;
		$inc[`sources.${source}.count`] = sum.count;
	}
	return $inc;
}

function activityLines(totals: WaitingTotals): Record<string, number> {
	return Object.fromEntries(
		Object.entries(totals.did ?? {})
			.filter(([, count]) => count !== 0)
			.map(([activity, count]) => [`activities.${activity}`, count]),
	);
}

async function forgetBatch(guildId: string, day: string, batch: string): Promise<void> {
	const change = { $pull: { applied: batch }, $set: { mark: randomUUID() } };
	const where = { _id: dayKey(guildId, day), applied: batch };
	await MoneyDay.updateOne(where, change, DURABLE).exec();
	await ActivityDay.updateOne(where, change, DURABLE).exec();
}

/** Finishes a batch an account holds: both records, then the account lets go, and only then is its number forgotten. */
async function finishBatch(account: AccountRef, flushing: FlushingBatch): Promise<void> {
	const { batch, day, totals } = flushing;
	const added =
		(await addOnce(MoneyDay, account, flushing, moneyLines(totals))) &&
		(await addOnce(ActivityDay, account, flushing, activityLines(totals)));
	if (added) {
		await Economy.updateOne(
			{ guildId: account.guildId, userId: account.userId, "flushing.batch": batch },
			{ $unset: { flushing: 1 } },
			{ timestamps: false, ...DURABLE },
		).exec();
	}
	await forgetBatch(account.guildId, day, batch);
}

/** Puts one waiting day under a number of its own, only while no other batch is on its way. */
async function takeBatch({ guildId, userId }: AccountRef, day: string): Promise<void> {
	const line = `waiting.${day}`;
	await Economy.updateOne(
		{ guildId, userId, flushing: { $exists: false }, [line]: { $exists: true } },
		[{ $set: { flushing: { batch: randomUUID(), day, totals: `$${line}` } } }, { $unset: line }],
		{ timestamps: false, updatePipeline: true, ...DURABLE },
	).exec();
}

/** Writes everything an account has waiting, oldest day first. Safe to run twice, at once or after a crash anywhere. */
export async function flushWaiting(account: AccountRef): Promise<void> {
	const { guildId, userId } = account;
	for (let round = 0; round < DAYS_A_PASS; round += 1) {
		const held = await Economy.findOne({ guildId, userId })
			.select("waiting flushing")
			.read("primary")
			.readConcern("majority")
			.lean<Pick<EconomyAccount, "waiting" | "flushing">>()
			.exec();
		if (held === null) return;
		if (held.flushing !== undefined) {
			await finishBatch(account, held.flushing);
			continue;
		}
		const [day] = Object.keys(held.waiting ?? {}).sort();
		if (day === undefined) {
			// Taking the last day leaves an empty shell, which a crash can leave behind too.
			await Economy.updateOne(
				{ guildId, userId, waiting: {} },
				{ $unset: { waiting: 1 } },
				{ timestamps: false },
			).exec();
			return;
		}
		await takeBatch(account, day);
	}
}

/**
 * Drops the numbers a crash left on a day after its account let go. An account is asked after the day was read, and a
 * number is only ever held once, so one nobody holds now is never held again, however long the bot was away.
 */
export async function forgetFinishedBatches(): Promise<void> {
	const left = { applied: { $gt: "" } };
	const fields = { guildId: 1, day: 1, applied: 1 } as const;
	type Left = Pick<MoneyDayRecord, "guildId" | "day" | "applied">;
	const days = [
		...(await MoneyDay.find(left).select(fields).read("primary").lean<Left[]>().exec()),
		...(await ActivityDay.find(left).select(fields).read("primary").lean<Left[]>().exec()),
	];
	for (const { guildId, day, applied } of days) {
		const held = new Set(
			await Economy.distinct("flushing.batch", { guildId, "flushing.batch": { $in: applied } })
				.read("primary")
				.readConcern("majority")
				.exec(),
		);
		for (const batch of applied) if (!held.has(batch)) await forgetBatch(guildId, day, batch);
	}
}

export async function findMoneyDay(guildId: string, day: string): Promise<MoneyDayRecord | null> {
	return MoneyDay.findById(dayKey(guildId, day)).lean<MoneyDayRecord>().exec();
}

export async function findActivityDay(guildId: string, day: string): Promise<ActivityDayRecord | null> {
	return ActivityDay.findById(dayKey(guildId, day)).lean<ActivityDayRecord>().exec();
}
