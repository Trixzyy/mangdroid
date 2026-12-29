import { DAY_MS, HOUR_MS, WEEK_MS } from "@config/constants";
import { isDuplicateKey } from "@database/duplicateKey.util";
import { heldAs, openedHolding, rebooked, stagedAs } from "@database/economyBook.util";
import { Lottery, type LotteryDraw, type LotteryFrequency, type LotteryRecord } from "@database/models/lottery.schema";
import { HELD } from "@database/moneyHeld.util";
import { flushWaiting, lotteryHolder, NOTHING_WAITING } from "@database/repositories/economyDayRepository";
import { lockedGuilds } from "@database/repositories/economyLockRepository";

/** One that was deleted is there only until its last totals are written, and nothing else may see it. */
const RUNNING = { closing: { $exists: false } } as const;

const CLOSING_ROUNDS = 5;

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
		// The one deleted a moment ago still has the server's one place.
		if (!isDuplicateKey(error)) throw error;
		await finishLottery(guildId);
		return save();
	}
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
		{ updatePipeline: true },
	).exec();
	if (ended.modifiedCount === 0) return false;
	await finishLottery(guildId);
	return true;
}

/** Writes out a deleted lottery's last totals, then lets it go. The writer does this too, for one a crash cut short. */
export async function finishLottery(guildId: string): Promise<void> {
	for (let round = 0; round < CLOSING_ROUNDS; round += 1) {
		await flushWaiting(lotteryHolder(guildId));
		const gone = await Lottery.deleteOne({ guildId, closing: true, ...NOTHING_WAITING }).exec();
		if (gone.deletedCount === 1 || (await Lottery.exists({ guildId, closing: true }).exec()) === null) return;
	}
	throw new Error("A lottery could not be deleted yet. It is tried again.");
}

export async function closingLotteries(lockedIds: readonly string[]): Promise<string[]> {
	return Lottery.distinct("guildId", { closing: true, guildId: { $nin: lockedIds } }).exec();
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
 * False when the lottery was deleted meanwhile, whose pot went with it, so there is nothing to pay the winners from.
 */
export async function recordDraw(drawn: LotteryRecord, draw: LotteryDraw): Promise<boolean> {
	// A lean read applies no default, and a NaN here would be written into the pot for good.
	const base = Number.isFinite(drawn.basePrizePool) ? drawn.basePrizePool : 0;
	const drawnEntries = { $literal: drawn.entries };
	const theirs = { $filter: { input: drawnEntries, as: "old", cond: { $eq: ["$$old.userId", "$$entry.userId"] } } };

	const paid = draw.winners.reduce((sum, winner) => sum + winner.prizeAmount, 0);
	const now = Date.now();
	const books =
		draw.winners.length === 0
			? stagedAs("held", "lottery-base", base - drawn.prizePool, now)
			: {
					...stagedAs("held", "lottery-prize", -paid, now),
					...stagedAs("held", "lottery-left", paid - drawn.prizePool, now),
					...stagedAs("held", "lottery-base", base, now),
				};

	const result = await Lottery.updateOne(
		{ guildId: drawn.guildId, ...RUNNING },
		[
			{
				$set: {
					...books,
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
		{ updatePipeline: true },
	).exec();
	return result.matchedCount === 1;
}
