import { DAY_MS, HOUR_MS, WEEK_MS } from "@config/constants";
import { isDuplicateKey } from "@database/duplicateKey.util";
import { DURABLE, heldAs, openedHolding, owing, rebooked, stagedAs } from "@database/economyBook.util";
import { Lottery, type LotteryDraw, type LotteryFrequency, type LotteryRecord } from "@database/models/lottery.schema";
import { HELD } from "@database/moneyHeld.util";
import { lotteryHolder } from "@database/repositories/economyDayRepository";
import { lockedGuilds } from "@database/repositories/economyLockRepository";
import { payOut, writeHolding } from "@database/repositories/moneyRepository";

/** One that was deleted is there only until its last totals are written, and nothing else may see it. */
const RUNNING = { closing: { $exists: false } } as const;

const UPSERT = {
	upsert: true as const,
	returnDocument: "after" as const,
	lean: true as const,
	setDefaultsOnInsert: true as const,
};

export function intervalFor(frequency: LotteryFrequency): number {
	switch (frequency) {
		case "hourly":
			return HOUR_MS;
		case "daily":
			return DAY_MS;
		case "weekly":
			return WEEK_MS;
	}
}

export async function getLottery(guildId: string): Promise<LotteryRecord | null> {
	return Lottery.findOne({ guildId, ...RUNNING })
		.lean<LotteryRecord>()
		.exec();
}

/** The pot holds what entrants paid, so changing the settings never touches it; a new lottery starts at its base. */
export async function saveLottery(
	guildId: string,
	fields: Partial<Omit<LotteryRecord, "guildId" | "entries" | "history" | "prizePool" | "createdAt" | "updatedAt">> & {
		lastModifiedBy: string;
	},
): Promise<LotteryRecord> {
	const base = fields.basePrizePool ?? 0;
	const save = (): Promise<LotteryRecord> =>
		Lottery.findOneAndUpdate(
			{ guildId, ...RUNNING },
			{
				$set: fields,
				$setOnInsert: {
					guildId,
					createdBy: fields.lastModifiedBy,
					prizePool: base,
					...openedHolding({ "lottery-base": base }),
				},
			},
			UPSERT,
		).exec() as Promise<LotteryRecord>;
	try {
		return await save();
	} catch (error) {
		// The one deleted before still has the server's one place, for as long as it owes somebody a prize.
		if (!isDuplicateKey(error)) throw error;
		await writeHolding(lotteryHolder(guildId));
		return (await startAgain(guildId, fields, base)) ?? save();
	}
}

/** Starts a new lottery in the place of a deleted one, keeping only the prizes that one still owes. */
async function startAgain(
	guildId: string,
	fields: Partial<LotteryRecord> & { lastModifiedBy: string },
	base: number,
): Promise<LotteryRecord | null> {
	const book = heldAs({ "lottery-base": base });
	const fresh = { isActive: true, isFrozen: false, basePrizePool: 0, maxWinners: 1, frequency: "weekly" as const };
	return Lottery.findOneAndUpdate(
		{ guildId, closing: true },
		{
			$set: { ...fresh, ...fields, createdBy: fields.lastModifiedBy, prizePool: base, history: [], ...book.$set },
			$inc: book.$inc,
			$unset: { closing: 1 },
		},
		{ returnDocument: "after", lean: true, runValidators: true },
	)
		.lean<LotteryRecord>()
		.exec();
}

/** False when there is no lottery, since freezing one deleted a moment ago must not create it again. */
export async function freezeLottery(guildId: string, isFrozen: boolean, lastModifiedBy: string): Promise<boolean> {
	return (
		(await Lottery.updateOne({ guildId, ...RUNNING }, { $set: { isFrozen, lastModifiedBy } }).exec()).matchedCount > 0
	);
}

export async function deleteLottery(guildId: string): Promise<boolean> {
	const ended = await Lottery.updateOne(
		{ guildId, ...RUNNING },
		rebooked(HELD.lottery, "held-closed", { closing: true, isActive: false, prizePool: 0, entries: [] }),
		{ updatePipeline: true, ...DURABLE },
	).exec();
	if (ended.modifiedCount === 0) return false;
	// What is left to write or to pay when this cannot is the writer's.
	await writeHolding(lotteryHolder(guildId));
	return true;
}

/** Adds tickets and grows the pool in one write, so entries cannot desynchronise from the pot. */
export async function addEntry(
	guildId: string,
	entry: { userId: string; userTag: string; tickets: number },
	feePaid: number,
): Promise<LotteryRecord | null> {
	const open = { guildId, isActive: true, isFrozen: false };
	const book = heldAs({ "lottery-ticket": feePaid });
	const stack = (): Promise<LotteryRecord | null> =>
		Lottery.findOneAndUpdate(
			{ ...open, "entries.userId": entry.userId },
			{ $inc: { "entries.$.tickets": entry.tickets, prizePool: feePaid, ...book.$inc }, $set: book.$set },
			{ returnDocument: "after", lean: true },
		)
			.lean<LotteryRecord>()
			.exec();

	const stacked = await stack();
	if (stacked) return stacked;

	// Pushed only while the person has no entry, so two first entries at once cannot make two rows for them.
	const pushed = await Lottery.findOneAndUpdate(
		{ ...open, "entries.userId": { $ne: entry.userId } },
		{
			$push: { entries: { ...entry, enteredAt: new Date() } },
			$inc: { prizePool: feePaid, ...book.$inc },
			$set: book.$set,
		},
		{ returnDocument: "after", lean: true },
	)
		.lean<LotteryRecord>()
		.exec();

	return pushed ?? stack();
}

/** Claims a due draw by moving `nextDrawTime` on only from the time it was read at; the answer carries the new time. */
export async function claimDueDraw(now: Date = new Date()): Promise<LotteryRecord | null> {
	// A draw empties the pot before it pays, so one in a server whose economy is shut waits.
	const guildId = { $nin: await lockedGuilds() };
	const due = await Lottery.findOne({ guildId, isActive: true, isFrozen: false, nextDrawTime: { $lte: now } })
		.lean<LotteryRecord>()
		.exec();
	if (!due) return null;

	const nextDrawTime = new Date(now.getTime() + intervalFor(due.frequency));

	return Lottery.findOneAndUpdate(
		{ guildId: due.guildId, nextDrawTime: due.nextDrawTime, ...RUNNING },
		{ $set: { nextDrawTime } },
		{ returnDocument: "after", lean: true },
	)
		.lean<LotteryRecord>()
		.exec();
}

/**
 * Takes away only the tickets and pot that were drawn, so a ticket bought while the draw ran stays for the next one.
 * The prizes are written on the lottery in the same update and paid from there, so each arrives whatever happens. False
 * when the lottery was deleted meanwhile, whose pot went with it, so there is nothing to pay the winners from.
 */
export async function recordDraw(drawn: LotteryRecord, draw: LotteryDraw): Promise<boolean> {
	// A lean read applies no default, and a NaN here would be written into the pot for good.
	const base = Number.isFinite(drawn.basePrizePool) ? drawn.basePrizePool : 0;
	const drawnEntries = { $literal: drawn.entries };
	const theirs = { $filter: { input: drawnEntries, as: "old", cond: { $eq: ["$$old.userId", "$$entry.userId"] } } };

	const prizes = draw.winners
		.filter(({ prizeAmount }) => prizeAmount > 0)
		.map(({ userId, prizeAmount }) => owing(userId, { "lottery-prize": prizeAmount }));
	const paid = draw.winners.reduce((sum, winner) => sum + winner.prizeAmount, 0);
	const now = Date.now();
	const books =
		draw.winners.length === 0
			? stagedAs("held", "lottery-base", base - drawn.prizePool, now)
			: {
					...stagedAs("held", "lottery-left", paid - drawn.prizePool, now),
					...stagedAs("held", "lottery-base", base, now),
				};

	const result = await Lottery.updateOne(
		{ guildId: drawn.guildId, ...RUNNING },
		[
			{
				$set: {
					...books,
					...(prizes.length === 0
						? {}
						: { owed: { $concatArrays: [{ $ifNull: ["$owed", []] }, { $literal: prizes }] }, unwritten: true }),
					entries: {
						$map: {
							// Whoever bought nothing since is dropped here, so only the few who did are searched for below.
							input: { $setDifference: ["$entries", drawnEntries] },
							as: "entry",
							in: {
								$mergeObjects: [
									"$$entry",
									{
										tickets: {
											$let: { vars: { theirs }, in: { $subtract: ["$$entry.tickets", { $sum: "$$theirs.tickets" }] } },
										},
									},
								],
							},
						},
					},
					prizePool: { $add: ["$prizePool", base - drawn.prizePool] },
					history: { $slice: [{ $concatArrays: [{ $ifNull: ["$history", []] }, [{ $literal: draw }]] }, -25] },
				},
			},
		],
		{ updatePipeline: true, ...DURABLE },
	).exec();
	if (result.matchedCount !== 1) return false;
	for (const prize of prizes) await payOut(lotteryHolder(drawn.guildId), prize);
	return true;
}
