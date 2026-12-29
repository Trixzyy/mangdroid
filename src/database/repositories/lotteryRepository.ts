import { randomUUID } from "node:crypto";
import { DAY_MS, HOUR_MS, WEEK_MS } from "@config/constants";
import { isDuplicateKey } from "@database/duplicateKey.util";
import { DURABLE, heldAs, openedHolding, owing, rebooked, stagedAs } from "@database/economyBook.util";
import {
	Lottery,
	type LotteryDraw,
	type LotteryFrequency,
	type LotteryRecord,
	type LotteryWinner,
} from "@database/models/lottery.schema";
import { HELD } from "@database/moneyHeld.util";
import { hasRoom, lotteryHolder } from "@database/repositories/economyDayRepository";
import { lockedGuilds } from "@database/repositories/economyLockRepository";
import { type Accepting, payOut, writeHolding } from "@database/repositories/moneyRepository";
import { DELETED_USER_ID, DELETED_USER_NAME } from "@testify/shared";

/** One that was deleted is there only until its last totals are written, and nothing else may see it. */
const RUNNING = { closing: { $exists: false } } as const;

const HISTORY_KEPT = 25;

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
	fields: Partial<
		Omit<LotteryRecord, "guildId" | "generation" | "entries" | "history" | "prizePool" | "createdAt" | "updatedAt">
	> & {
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
					generation: randomUUID(),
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
			$set: {
				...fresh,
				...fields,
				generation: randomUUID(),
				createdBy: fields.lastModifiedBy,
				prizePool: base,
				history: [],
				...book.$set,
			},
			$inc: book.$inc,
			$unset: { closing: 1, drawing: 1 },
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

/** What a ticket was bought for: that one lottery, at that price. One from before lotteries had a generation has none. */
export function sameLottery({ generation, entryFee }: Pick<LotteryRecord, "generation" | "entryFee">): object {
	return { generation: generation ?? { $exists: false }, entryFee };
}

/** Adds tickets and takes what they cost into the pool in one write, so entries cannot desynchronise from the pot. */
export async function addEntry(
	guildId: string,
	entry: { userId: string; userTag: string; tickets: number },
	feePaid: number,
	on?: Accepting,
	only?: object,
): Promise<LotteryRecord | null> {
	const open = { guildId, isActive: true, isFrozen: false, ...only, ...on?.where };
	const options = { returnDocument: "after" as const, lean: true as const, ...DURABLE };
	const book = heldAs({ "lottery-ticket": feePaid });
	const stack = (): Promise<LotteryRecord | null> =>
		Lottery.findOneAndUpdate(
			{ ...open, "entries.userId": entry.userId },
			{
				$inc: { "entries.$.tickets": entry.tickets, prizePool: feePaid, ...book.$inc },
				$push: { ...on?.$push },
				$set: book.$set,
			},
			options,
		)
			.lean<LotteryRecord>()
			.exec();

	const stacked = await stack();
	if (stacked) return stacked;

	// Pushed only while the person has no entry, so two first entries at once cannot make two rows for them.
	const pushed = await Lottery.findOneAndUpdate(
		{ ...open, "entries.userId": { $ne: entry.userId } },
		{
			$push: { entries: { ...entry, enteredAt: new Date() }, ...on?.$push },
			$inc: { prizePool: feePaid, ...book.$inc },
			$set: book.$set,
		},
		options,
	)
		.lean<LotteryRecord>()
		.exec();

	return pushed ?? stack();
}

/** Claims a due draw by moving `nextDrawTime` on only from the time it was read at; the answer carries the new time. */
export async function claimDueDraw(now: Date = new Date()): Promise<LotteryRecord | null> {
	// A draw empties the pot before it pays, so one in a server whose economy is shut waits, and so does one whose
	// winners could not be written down: its tickets and its pot stay as they are until there is room.
	const guildId = { $nin: await lockedGuilds() };
	const due = await Lottery.findOne({
		guildId,
		isActive: true,
		isFrozen: false,
		nextDrawTime: { $lte: now },
		...hasRoom,
	})
		.lean<LotteryRecord>()
		.exec();
	if (!due) return null;

	const nextDrawTime = new Date(now.getTime() + intervalFor(due.frequency));

	return Lottery.findOneAndUpdate(
		{ guildId: due.guildId, nextDrawTime: due.nextDrawTime, ...RUNNING },
		{ $set: { nextDrawTime, drawing: randomUUID() } },
		{ returnDocument: "after", lean: true },
	)
		.lean<LotteryRecord>()
		.exec();
}

/** Who bought a ticket and when: somebody whose data was deleted and who came back since has a new entry. */
const sameEntry = (one: string, other: string): object => ({
	$and: [{ $eq: [`${one}.userId`, `${other}.userId`] }, { $eq: [`${one}.enteredAt`, `${other}.enteredAt`] }],
});

/**
 * Takes away only the tickets and pot that were drawn, so a ticket bought while the draw ran stays for the next one.
 * The prizes are written on the lottery in the same update and paid from there, so each arrives whatever happens.
 *
 * The draw was made from a copy, so the update asks the lottery itself who is still in it: a winner whose data was
 * deleted since is neither owed nor named, and their prize ends as held money with nobody left to go to. Answers the
 * winners as recorded, or null when this draw is no longer the one to record: the lottery was deleted meanwhile, or the
 * draw was claimed again or is already recorded.
 */
export async function recordDraw(drawn: LotteryRecord, draw: LotteryDraw): Promise<LotteryWinner[] | null> {
	if (drawn.drawing === undefined) return null;
	// A lean read applies no default, and a NaN here would be written into the pot for good.
	const base = Number.isFinite(drawn.basePrizePool) ? drawn.basePrizePool : 0;
	const drawnEntries = { $literal: drawn.entries };
	const theirs = { $filter: { input: drawnEntries, as: "old", cond: sameEntry("$$old", "$$entry") } };

	const winnerIds = new Set(draw.winners.map(({ userId }) => userId));
	const winning = { $literal: drawn.entries.filter(({ userId }) => winnerIds.has(userId)) };
	const entered = { $filter: { input: "$entries", as: "entry", cond: sameEntry("$$entry", "$$old") } };
	const stillIn = {
		$map: {
			input: { $filter: { input: winning, as: "old", cond: { $gt: [{ $size: entered }, 0] } } },
			as: "old",
			in: "$$old.userId",
		},
	};

	const prizes = draw.winners
		.filter(({ prizeAmount }) => prizeAmount > 0)
		.map(({ userId, prizeAmount }) => owing(userId, { "lottery-prize": prizeAmount }));
	const isIn = (userId: string): object => ({ $in: [userId, "$stillIn"] });
	const owed = { $filter: { input: { $literal: prizes }, as: "prize", cond: isIn("$$prize.toId") } };
	const ended = { $filter: { input: { $literal: prizes }, as: "prize", cond: { $not: [isIn("$$prize.toId")] } } };
	const endedAmount = { $reduce: { input: ended, initialValue: 0, in: { $add: ["$$value", "$$this.amount"] } } };
	const winners = {
		$map: {
			input: { $literal: draw.winners },
			as: "winner",
			in: {
				$cond: [
					isIn("$$winner.userId"),
					"$$winner",
					{ $mergeObjects: ["$$winner", { userId: DELETED_USER_ID, userTag: DELETED_USER_NAME }] },
				],
			},
		},
	};

	const paid = draw.winners.reduce((sum, winner) => sum + winner.prizeAmount, 0);
	const now = Date.now();
	const books =
		draw.winners.length === 0
			? stagedAs("held", "lottery-base", base - drawn.prizePool, now)
			: {
					...stagedAs("held", "lottery-left", paid - drawn.prizePool, now),
					...stagedAs("held", "lottery-base", base, now),
					...stagedAs("held", "held-closed", { $multiply: [endedAmount, -1] }, now),
				};

	const recorded = await Lottery.findOneAndUpdate(
		{ guildId: drawn.guildId, drawing: drawn.drawing, ...RUNNING },
		[
			{ $set: { stillIn } },
			{
				$set: {
					...books,
					...(prizes.length === 0
						? {}
						: { owed: { $concatArrays: [{ $ifNull: ["$owed", []] }, owed] }, unwritten: true }),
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
					history: {
						$slice: [
							{
								$concatArrays: [
									{ $ifNull: ["$history", []] },
									[{ $mergeObjects: [{ $literal: { ...draw, winners: [] } }, { winners }] }],
								],
							},
							-HISTORY_KEPT,
						],
					},
				},
			},
			{ $unset: ["stillIn", "drawing"] },
		],
		{ updatePipeline: true, returnDocument: "after", ...DURABLE, projection: { owed: 1, history: { $slice: -1 } } },
	)
		.lean<Pick<LotteryRecord, "owed" | "history">>()
		.exec();
	if (recorded === null) return null;
	const written = new Set(recorded.owed?.map(({ id }) => id));
	for (const prize of prizes) if (written.has(prize.id)) await payOut(lotteryHolder(drawn.guildId), prize);
	return recorded.history[0]?.winners ?? [];
}
