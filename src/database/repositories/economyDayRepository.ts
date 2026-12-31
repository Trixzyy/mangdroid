import { randomUUID } from "node:crypto";
import { type Model } from "mongoose";
import { type Activity } from "@config/moneySources";
import { isDuplicateKey } from "@database/duplicateKey.util";
import { DURABLE } from "@database/economyBook.util";
import { Bounty } from "@database/models/bounty.schema";
import { Economy, type EconomyAccount } from "@database/models/economy.schema";
import { ActivityDay, type ActivityDayRecord, MoneyDay, type MoneyDayRecord } from "@database/models/economyDay.schema";
import { Heist } from "@database/models/heist.schema";
import { Lottery } from "@database/models/lottery.schema";
import { MangoStashEntry } from "@database/models/mangoStash.schema";
import {
	type Bookkeeping,
	type FlushingBatch,
	type MoneySums,
	type Placing,
	type WaitingTotals,
} from "@database/models/moneyBook.schema";
import { CasinoHand, CasinoRound } from "@database/models/retiredCasino.schema";

/**
 * Moves the waiting totals of an account, or of anything else that holds money, into the server's daily records, each batch exactly once. The rules that make it
 * so, and why none of them is a matter of time, are in `docs/conventions/decisions/money-record.md`.
 */

export type HolderRecord = Bookkeeping & { guildId: string };

/** One record that books what it holds, and how to find it. */
export interface Holder {
	records: Model<HolderRecord>;
	guildId: string;
	where: object;
	/** Whose account it is, when it is one: only an account can be given back what it owes. */
	userId?: string;
	/** Matches it once it has ended, after which it is deleted as soon as nothing is left on it. */
	spent?: object;
}

const asRecords = (records: unknown): Model<HolderRecord> => records as Model<HolderRecord>;

export const accountHolder = ({ guildId, userId }: Pick<EconomyAccount, "guildId" | "userId">): Holder => ({
	records: asRecords(Economy),
	guildId,
	where: { guildId, userId },
	userId,
});

const oneInServer =
	(records: unknown, spent?: object) =>
	(guildId: string): Holder => ({
		records: asRecords(records),
		guildId,
		where: { guildId },
		...(spent === undefined ? {} : { spent }),
	});

export const heistHolder = oneInServer(Heist, { status: "done", "crew.0": { $exists: false }, gear: null });
export const lotteryHolder = oneInServer(Lottery, { closing: true });
export const stashHolder = oneInServer(MangoStashEntry);

/** A bounty nobody has put money on: what is left when a poster could not pay, or a stop came first. */
const NEVER_POSTED = { status: "open", pot: 0, "posters.0": { $exists: false }, raid: null, lastRaidAt: null };

/** By its own id, since one that has ended no longer names its target. */
export const bountyHolder = ({ _id, guildId }: { _id: unknown; guildId: string }): Holder => ({
	records: asRecords(Bounty),
	guildId,
	where: { _id },
	spent: { $or: [{ closing: true }, NEVER_POSTED] },
});

/** The record that money on its way in is for. */
export function keeperOf(guildId: string, { into, id }: Pick<Placing, "into" | "id">): Holder {
	switch (into) {
		case "heist":
			return heistHolder(guildId);
		case "bounty":
			return bountyHolder({ _id: id, guildId });
		case "lottery":
			return lotteryHolder(guildId);
		case "stash":
			return stashHolder(guildId);
	}
}

export const casinoHolder = (
	records: typeof CasinoHand,
	{ _id, guildId }: { _id: unknown; guildId: string },
): Holder => ({
	records: asRecords(records),
	guildId,
	where: { _id },
	...(records === CasinoHand ? { spent: { refunding: true } } : {}),
});

const EVERY_BOOK = [Economy, Heist, Bounty, Lottery, MangoStashEntry].map(asRecords);

/** Everything but an account that can owe somebody a payout. */
export const PAYERS = [Heist, Bounty, Lottery, MangoStashEntry, CasinoHand, CasinoRound].map(asRecords);

/**
 * How many payouts may wait on one record before nothing new that would add to them is started there. A record can hold
 * some 16 MB, past which every change to it is refused; this many take up well under one.
 */
export const OWED_LIMIT = 1_000;

/** Asked before any money is taken, so what does not fit is not started rather than lost. */
export const hasRoom = { [`owed.${String(OWED_LIMIT - 1)}`]: { $exists: false } };

/** For a deletion: a record goes only once everything it booked is on the daily records, everybody is paid, and no
 * account still has a note for money that is in here. */
export const NOTHING_WAITING = {
	waiting: { $exists: false },
	flushing: { $exists: false },
	"owed.0": { $exists: false },
	"settled.0": { $exists: false },
} as const;

const TRIES = 60;
/** Enough for any account in use; whatever is left waits for the next pass. */
const DAYS_A_PASS = 400;

const dayKey = (guildId: string, day: string): string => `${guildId}:${day}`;

type DayState = Pick<MoneyDayRecord, "_id" | "applied" | "mark">;

export async function openDay<T extends DayState>(days: Model<T>, guildId: string, day: string): Promise<DayState> {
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

async function stillHeld({ records, where }: Holder, batch: string): Promise<boolean> {
	const held = await records
		.exists({ ...where, "flushing.batch": batch })
		.read("primary")
		.readConcern("majority")
		.exec();
	return held !== null;
}

/**
 * Adds a batch to one day record at most once, and answers false when somebody else has finished it. The day is read
 * before the holder: a batch leaves `applied` only after its holder let go of it, so one the holder still has
 * cannot have been added and forgotten by then, and one added since changed `mark`, which refuses this write.
 */
async function addOnce<T extends DayState>(
	days: Model<T>,
	holder: Holder,
	{ batch, day }: FlushingBatch,
	$inc: Record<string, number>,
): Promise<boolean> {
	if (Object.keys($inc).length === 0) return true;
	for (let attempt = 0; attempt < TRIES; attempt += 1) {
		const record = await openDay(days, holder.guildId, day);
		if (record.applied.includes(batch)) return true;
		if (!(await stillHeld(holder, batch))) return false;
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

function linesFor(field: string, sums: MoneySums<string> = {}): Record<string, number> {
	const $inc: Record<string, number> = {};
	for (const [source, sum] of Object.entries(sums)) {
		if (sum === undefined || (sum.amount === 0 && sum.count === 0)) continue;
		$inc[`${field}.${source}.amount`] = sum.amount;
		$inc[`${field}.${source}.count`] = sum.count;
	}
	return $inc;
}

const moneyLines = ({ money, held, property }: WaitingTotals): Record<string, number> => ({
	...linesFor("sources", money),
	...linesFor("held", held),
	...linesFor("property", property),
});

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

/** Finishes a batch a record holds: both days, then the record lets go, and only then is its number forgotten. */
async function finishBatch(holder: Holder, flushing: FlushingBatch): Promise<void> {
	const { batch, day, totals } = flushing;
	const added =
		(await addOnce(MoneyDay, holder, flushing, moneyLines(totals))) &&
		(await addOnce(ActivityDay, holder, flushing, activityLines(totals)));
	if (added) {
		await holder.records
			.updateOne(
				{ ...holder.where, "flushing.batch": batch },
				{ $unset: { flushing: 1 } },
				{ timestamps: false, ...DURABLE },
			)
			.exec();
	}
	await forgetBatch(holder.guildId, day, batch);
}

/** Puts one waiting day under a number of its own, only while no other batch is on its way. */
async function takeBatch({ records, where }: Holder, day: string): Promise<void> {
	const line = `waiting.${day}`;
	await records
		.updateOne(
			{ ...where, flushing: { $exists: false }, [line]: { $exists: true } },
			[{ $set: { flushing: { batch: randomUUID(), day, totals: `$${line}` } } }, { $unset: line }],
			{ timestamps: false, updatePipeline: true, ...DURABLE },
		)
		.exec();
}

/** Writes everything a record has waiting, oldest day first. Safe to run twice, at once or after a crash anywhere. */
export async function flushWaiting(holder: Holder): Promise<void> {
	const { records, where } = holder;
	const taken = new Set<string>();
	for (let round = 0; round < DAYS_A_PASS; round += 1) {
		const held = await records
			.findOne(where)
			.select("waiting flushing")
			.read("primary")
			.readConcern("majority")
			.lean<Bookkeeping>()
			.exec();
		if (held === null) return;
		if (held.flushing !== undefined) {
			await finishBatch(holder, held.flushing);
			continue;
		}
		const [day] = Object.keys(held.waiting ?? {}).sort();
		if (day === undefined) {
			// Taking the last day leaves an empty shell, which a crash can leave behind too.
			await records.updateOne({ ...where, waiting: {} }, { $unset: { waiting: 1 } }, { timestamps: false }).exec();
			return;
		}
		// Something busy fills today again as fast as it is emptied, and the next pass is soon enough for that.
		if (taken.has(day)) return;
		taken.add(day);
		await takeBatch(holder, day);
	}
}

/** Everything but the accounts that has something to write, which the writer goes through one at a time. */
export async function unwrittenHoldings(lockedIds: readonly string[]): Promise<Holder[]> {
	const where = { unwritten: true, guildId: { $nin: lockedIds } };
	const guilds = async (records: unknown): Promise<string[]> =>
		(await asRecords(records).find(where).select("guildId").lean<HolderRecord[]>().exec()).map(
			({ guildId }) => guildId,
		);
	type Found = { _id: unknown; guildId: string }[];
	const [bounties, hands, rounds] = await Promise.all([
		Bounty.find(where).select("guildId").lean<Found>().exec(),
		CasinoHand.find(where).select("guildId").lean<Found>().exec(),
		CasinoRound.find(where).select("guildId").lean<Found>().exec(),
	]);
	return [
		...(await guilds(Heist)).map(heistHolder),
		...bounties.map(bountyHolder),
		...(await guilds(Lottery)).map(lotteryHolder),
		...(await guilds(MangoStashEntry)).map(stashHolder),
		...hands.map((hand) => casinoHolder(CasinoHand, hand)),
		...rounds.map((round) => casinoHolder(CasinoRound, round)),
	];
}

/**
 * Drops the numbers a crash left on a day after its holder let go. The holders are asked after the day was read, and a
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
		const held = new Set<unknown>();
		for (const records of EVERY_BOOK) {
			const batches = await records
				.distinct("flushing.batch", { guildId, "flushing.batch": { $in: applied } })
				.read("primary")
				.readConcern("majority")
				.exec();
			for (const batch of batches) held.add(batch);
		}
		for (const batch of applied) if (!held.has(batch)) await forgetBatch(guildId, day, batch);
	}
}

export async function findMoneyDay(guildId: string, day: string): Promise<MoneyDayRecord | null> {
	return MoneyDay.findById(dayKey(guildId, day)).lean<MoneyDayRecord>().exec();
}

/** How often each kind of activity was finished on these days together. */
export async function sumActivities(
	guildId: string,
	days: readonly string[],
): Promise<ActivityDayRecord["activities"]> {
	const records = await ActivityDay.find({ _id: { $in: days.map((day) => dayKey(guildId, day)) } })
		.select("activities")
		.lean<Pick<ActivityDayRecord, "activities">[]>()
		.exec();
	const sums: ActivityDayRecord["activities"] = {};
	for (const { activities } of records) {
		for (const [activity, count] of Object.entries(activities) as [Activity, number][]) {
			sums[activity] = (sums[activity] ?? 0) + count;
		}
	}
	return sums;
}

export async function findActivityDay(guildId: string, day: string): Promise<ActivityDayRecord | null> {
	return ActivityDay.findById(dayKey(guildId, day)).lean<ActivityDayRecord>().exec();
}
