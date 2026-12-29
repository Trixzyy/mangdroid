import { randomUUID } from "node:crypto";
import { type UpdateQuery } from "mongoose";
import { ECONOMY } from "@config/constants";
import { type MoneyIn, type MoneyOut } from "@config/moneySources";
import {
	booked,
	bookedStage,
	DURABLE,
	heldAs,
	type MoneyParts,
	OPEN,
	type Purse,
	stagedAs,
} from "@database/economyBook.util";
import { type AccountShut, Economy, type EconomyAccount, type OwedNote } from "@database/models/economy.schema";
import { type EconomyClosure, EconomyClosureEntry } from "@database/models/economyClosure.schema";
import { LIQUID, PROPERTY } from "@database/moneyHeld.util";
import {
	accountHolder,
	flushWaiting,
	forgetFinishedBatches,
	NOTHING_WAITING,
	unwrittenHoldings,
	writeHolding,
} from "@database/repositories/economyDayRepository";
import { economyLocked, lockedGuilds, refuseWhileLocked } from "@database/repositories/economyLockRepository";
import { closingLotteries, finishLottery } from "@database/repositories/lotteryRepository";
import { getTuning } from "@database/repositories/tuningRepository";

/**
 * Opening, paying, charging and closing accounts. Every balance change books its source in the same update, and money
 * for another member is noted on the sender until it is known to have arrived. The rules are in
 * `docs/conventions/decisions/money-record.md`; `economyRepository.ts` hands these on to the rest of the bot.
 */

const LEAN = { lean: true as const, returnDocument: "after" as const };

const QUIET = { timestamps: false } as const;

/** Bumped whenever stored accounts need converting on read, which `convertAccount` does once per record. */
export const ECONOMY_VERSION = 1;

const owedUpgrades = {
	$reduce: {
		input: { $ifNull: ["$inventory", []] },
		initialValue: 0,
		in: {
			$add: [
				"$$value",
				{ $cond: [{ $eq: ["$$this.itemId", "bank_upgrade"] }, { $ifNull: ["$$this.quantity", 1] }, 0] },
			],
		},
	},
};

/**
 * The Stage 7 rebalance, applied to an older record as one update so it runs once whoever reads it first: each Bank
 * Upgrade is refunded into the bank, and the job level catches up with the shifts already worked.
 */
async function convertAccount(guildId: string, userId: string, now: Date): Promise<void> {
	await Economy.updateOne(
		{ guildId, userId, ...OPEN, economyVersion: { $exists: false } },
		[
			{ $set: { upgradeRefund: { $multiply: [owedUpgrades, ECONOMY.bankUpgradeRefund] } } },
			{
				$set: {
					bank: { $add: [{ $ifNull: ["$bank", 0] }, "$upgradeRefund"] },
					...bookedStage("upgrade-refund", "$upgradeRefund", now.getTime()),
					inventory: {
						$filter: { input: { $ifNull: ["$inventory", []] }, cond: { $ne: ["$$this.itemId", "bank_upgrade"] } },
					},
					jobLevel: {
						$max: [
							{ $ifNull: ["$jobLevel", 0] },
							{
								$min: [
									ECONOMY.jobLevelCap,
									{ $floor: { $divide: [{ $ifNull: ["$worked", 0] }, ECONOMY.jobShiftsPerLevel] } },
								],
							},
						],
					},
					economyVersion: ECONOMY_VERSION,
					convertedAt: now,
				},
			},
		],
		{ updatePipeline: true },
	).exec();
}

/** Converts a record read before the rebalance and reads it again; a current one comes straight back. */
async function current(account: EconomyAccount | null): Promise<EconomyAccount | null> {
	if (account === null || account.economyVersion !== undefined) return account;
	await convertAccount(account.guildId, account.userId, new Date());
	return Economy.findOne({ guildId: account.guildId, userId: account.userId }).lean<EconomyAccount>().exec();
}

export async function findAccount(guildId: string, userId: string): Promise<EconomyAccount | null> {
	return current(await Economy.findOne({ guildId, userId }).lean<EconomyAccount>().exec());
}

type PaidOnce = Pick<EconomyClosure, "achievements" | "quests" | "goal" | "lastGoal">;

export async function findClosure(guildId: string, userId: string): Promise<PaidOnce | null> {
	return EconomyClosureEntry.findOne({ guildId, userId })
		.select("achievements quests goal lastGoal")
		.lean<PaidOnce>()
		.exec();
}

/** Lets a new account be used once the lock was read after the account was there for a lock to find. */
async function letIn(account: EconomyAccount): Promise<EconomyAccount> {
	const { guildId, userId } = account;
	await refuseWhileLocked(guildId);
	await Economy.updateOne({ guildId, userId, shut: "opening" }, { $unset: { shut: 1 } }, QUIET).exec();
	const { shut: _opening, ...open } = account;
	return open;
}

/** Opens an account on first use; one closed here before gets no second starting wallet, achievement or quest reward. */
export async function getOrCreateAccount(guildId: string, userId: string): Promise<EconomyAccount> {
	let existing = await findAccount(guildId, userId);
	if (existing?.shut === "closing") {
		await finishClosing(guildId, userId);
		existing = await findAccount(guildId, userId);
	}
	if (existing !== null) return existing.shut === "opening" ? letIn(existing) : existing;

	const closure = await findClosure(guildId, userId);
	const startingWallet = closure === null ? (await getTuning(guildId)).startingWallet : 0;
	const starting = booked("wallet", { "starting-money": startingWallet + ECONOMY.startingBank });
	const account = (await Economy.findOneAndUpdate(
		{ guildId, userId },
		{
			$setOnInsert: {
				guildId,
				userId,
				...starting.$inc,
				...starting.$set,
				wallet: startingWallet,
				bank: ECONOMY.startingBank,
				economyVersion: ECONOMY_VERSION,
				convertedAt: new Date(),
				shut: "opening",
				mark: randomUUID(),
				...(closure === null
					? {}
					: {
							achievements: closure.achievements,
							quests: closure.quests,
							goal: closure.goal ?? null,
							lastGoal: closure.lastGoal ?? null,
						}),
			},
		},
		{ ...LEAN, upsert: true, setDefaultsOnInsert: true },
	).exec()) as EconomyAccount;
	const ready = account.shut === "opening" ? await letIn(account) : account;
	return (await current(ready)) ?? ready;
}

/** A refused change is told apart from a shut economy, so nobody reads "you cannot afford that" during maintenance. */
export async function orRefusal<T>(guildId: string, done: T | null): Promise<T | null> {
	if (done === null) await refuseWhileLocked(guildId);
	return done;
}

const ADJUST_ATTEMPTS = 3;

/** Made first when missing, and made again when it was deleted between the two writes, so a payout is never lost. */
async function pay(purse: Purse, guildId: string, userId: string, parts: MoneyParts): Promise<EconomyAccount> {
	for (let attempt = 0; attempt < ADJUST_ATTEMPTS; attempt += 1) {
		await getOrCreateAccount(guildId, userId);
		const account = (await Economy.findOneAndUpdate(
			{ guildId, userId, ...OPEN },
			booked(purse, parts),
			LEAN,
		).exec()) as EconomyAccount | null;
		if (account !== null) return account;
		await refuseWhileLocked(guildId);
	}

	throw new Error(`The ${purse} of ${userId} in ${guildId} could not be changed: the account kept being deleted.`);
}

export async function adjustWallet(
	guildId: string,
	userId: string,
	amount: number,
	source: MoneyIn,
): Promise<EconomyAccount> {
	return pay("wallet", guildId, userId, { [source]: amount });
}

export async function adjustBank(
	guildId: string,
	userId: string,
	amount: number,
	source: MoneyIn,
): Promise<EconomyAccount> {
	return pay("bank", guildId, userId, { [source]: amount });
}

/** One payment made of several sources, such as a stake coming back together with what it won. */
export async function payWallet(
	guildId: string,
	userId: string,
	parts: Partial<Record<MoneyIn, number>>,
): Promise<EconomyAccount> {
	return pay("wallet", guildId, userId, parts);
}

/** A negative debit would be a credit, so one is a bug however it arrived, and nothing moves. */
export function refuseNegative(amount: number): void {
	if (!Number.isFinite(amount) || amount < 0)
		throw new Error(`Refused to debit ${String(amount)}: a debit is never negative.`);
}

/** The filter requires sufficient funds, so two concurrent spends cannot both succeed. */
async function charge(
	purse: Purse,
	guildId: string,
	userId: string,
	amount: number,
	source: MoneyOut,
): Promise<EconomyAccount | null> {
	refuseNegative(amount);
	const charged = await Economy.findOneAndUpdate(
		{ guildId, userId, ...OPEN, [purse]: { $gte: amount } },
		booked(purse, { [source]: -amount }),
		LEAN,
	)
		.lean<EconomyAccount>()
		.exec();
	return orRefusal(guildId, charged);
}

export async function debitWallet(
	guildId: string,
	userId: string,
	amount: number,
	source: MoneyOut,
): Promise<EconomyAccount | null> {
	return charge("wallet", guildId, userId, amount, source);
}

export async function debitBank(
	guildId: string,
	userId: string,
	amount: number,
	source: MoneyOut,
): Promise<EconomyAccount | null> {
	return charge("bank", guildId, userId, amount, source);
}

/** What an account may still send on one UTC day. */
export interface DailySend {
	day: string;
	limit: number;
}

export interface Payment {
	guildId: string;
	fromId: string;
	toId: string;
	amount: number;
	/** What it is booked as when it leaves, and when it arrives. */
	out: MoneyOut;
	into: MoneyIn;
	/** Holds the sender to a day's limit. */
	daily?: DailySend;
}

/** The day's total is checked in the update that takes the money, so two transfers at once cannot both fit under it. */
async function takeForNote(payment: Payment, note: OwedNote): Promise<EconomyAccount | null> {
	const { guildId, fromId, amount, out, daily } = payment;
	const book = booked("wallet", { [out]: -amount });
	const held = heldAs({ [out]: amount });
	const take = (where: object, $inc: object, $set: object): Promise<EconomyAccount | null> =>
		Economy.findOneAndUpdate(
			{ guildId, userId: fromId, ...OPEN, wallet: { $gte: amount }, ...where },
			{ $inc: { ...book.$inc, ...held.$inc, ...$inc }, $set: { ...book.$set, ...$set }, $push: { owed: note } },
			{ ...LEAN, ...DURABLE },
		)
			.lean<EconomyAccount>()
			.exec();

	if (daily === undefined) return take({}, {}, {});
	const { day, limit } = daily;
	if (amount > limit) return null;
	// The day's first transfer starts the total and any other adds to it; one racing the first lands in the second round.
	for (let round = 0; round < 2; round += 1) {
		const taken =
			(await take({ "sent.day": day, "sent.total": { $lte: limit - amount } }, { "sent.total": amount }, {})) ??
			(await take({ "sent.day": { $ne: day } }, {}, { sent: { day, total: amount } }));
		if (taken !== null) return taken;
	}
	return null;
}

/**
 * Moves money between two members. It leaves the sender together with a note of who it is for, so from then on it
 * arrives exactly once whatever happens to the bot; null when the sender could not pay. `arrived` is false when the
 * delivery could not be finished now, which leaves it to the writer's next pass.
 */
export async function sendMoney(payment: Payment): Promise<{ from: EconomyAccount; arrived: boolean } | null> {
	const { guildId, fromId, toId, amount, into } = payment;
	refuseNegative(amount);
	const note: OwedNote = { id: randomUUID(), toId, amount, into };
	const from = await orRefusal(guildId, await takeForNote(payment, note));
	if (from === null) return null;
	try {
		await deliver(guildId, fromId, note);
		return { from, arrived: true };
	} catch {
		// Failing here would tell the sender nothing moved, when the note already promises that it will.
		return { from, arrived: false };
	}
}

/** Read as the whole replica set agrees it is, since what these reads find is what makes paying twice impossible. */
const settled = { read: "primary", concern: "majority" } as const;

type Receiver = Pick<EconomyAccount, "settled" | "mark" | "shut"> & { _id: unknown };

async function receiverOf(guildId: string, userId: string): Promise<Receiver | null> {
	return Economy.findOne({ guildId, userId })
		.select("settled mark shut")
		.read(settled.read)
		.readConcern(settled.concern)
		.lean<Receiver>()
		.exec();
}

type NoteState = "owed" | "returning" | "gone";

async function noteState(guildId: string, noteId: string): Promise<NoteState> {
	const sender = await Economy.findOne({ guildId, "owed.id": noteId })
		.select("owed")
		.read(settled.read)
		.readConcern(settled.concern)
		.lean<Pick<EconomyAccount, "owed">>()
		.exec();
	const note = sender?.owed?.find((owed) => owed.id === noteId);
	if (note === undefined) return "gone";
	return note.returning === true ? "returning" : "owed";
}

const DELIVERY_TRIES = 60;

/**
 * Pays one owed note in at most once, and clears it. The receiver is read before the note: its id leaves `settled` only
 * after the note is gone, so a note still owed whose id is not there has not been paid in, and one paid in since changed
 * `mark`, which refuses this write. How many are outstanding, and how old they are, makes no difference.
 */
export async function deliver(guildId: string, fromId: string, note: OwedNote): Promise<void> {
	for (let attempt = 0; attempt < DELIVERY_TRIES; attempt += 1) {
		const receiver = await receiverOf(guildId, note.toId);
		const state = await noteState(guildId, note.id);
		if (state === "gone") return;
		if (state === "returning") {
			await giveBack(guildId, fromId, note);
			return;
		}
		if (receiver === null || receiver.shut === "opening" || receiver.shut === "closing") {
			await getOrCreateAccount(guildId, note.toId);
			continue;
		}
		if (!(receiver.settled ?? []).includes(note.id)) {
			const book = booked("wallet", { [note.into]: note.amount });
			const paid = await Economy.updateOne(
				{ _id: receiver._id, ...OPEN, mark: receiver.mark ?? null },
				{ $inc: book.$inc, $push: { settled: note.id }, $set: { unwritten: true, mark: randomUUID() } },
				DURABLE,
			).exec();
			if (paid.modifiedCount !== 1) {
				await refuseWhileLocked(guildId);
				continue;
			}
		}
		await clearNote(guildId, fromId, note);
		await forgetSettled(guildId, note.toId, note.id);
		return;
	}
	throw new Error("An account was too busy to pay into. The payment is kept and tried again.");
}

/** Clears a note that is over, and books the money as no longer held: paid in unless `as` says it ended otherwise. */
async function clearNote(
	guildId: string,
	fromId: string,
	note: OwedNote,
	as: MoneyIn | "held-closed" = note.into,
	where: object = {},
): Promise<void> {
	const book = heldAs({ [as]: -note.amount });
	await Economy.updateOne(
		{ guildId, userId: fromId, "owed.id": note.id, ...where },
		{ $pull: { owed: { id: note.id } }, $inc: book.$inc, $set: book.$set },
		{ ...QUIET, ...DURABLE },
	).exec();
}

/** Only ever called for a note known to be gone, which is the acknowledgement that lets its id be forgotten. */
async function forgetSettled(guildId: string, userId: string, noteId: string): Promise<void> {
	await Economy.updateOne(
		{ guildId, userId, settled: noteId },
		{ $pull: { settled: noteId }, $set: { mark: randomUUID() } },
		{ ...QUIET, ...DURABLE },
	).exec();
}

/** Delivers what an account still owes and forgets the ids whose notes are gone. */
async function finishPayments(account: EconomyAccount): Promise<void> {
	const { guildId, userId } = account;
	for (const note of account.owed ?? []) await deliver(guildId, userId, note);
	for (const id of account.settled ?? []) {
		if ((await noteState(guildId, id)) === "gone") await forgetSettled(guildId, userId, id);
	}
}

/** Ends what a closing account still owes with nobody paid, apart from a payment that had already arrived. */
async function dropPayments({
	guildId,
	userId,
	owed,
}: Pick<EconomyAccount, "guildId" | "userId" | "owed">): Promise<void> {
	for (const note of owed ?? []) {
		const arrived = (await receiverOf(guildId, note.toId))?.settled?.includes(note.id) === true;
		await clearNote(guildId, userId, note, arrived ? note.into : "held-closed");
	}
	await Economy.updateOne(
		{ guildId, userId, "owed.0": { $exists: false } },
		{ $unset: { owed: 1, settled: 1 } },
		{ ...QUIET, ...DURABLE },
	).exec();
}

/**
 * Takes everything out of the accounts `where` matches and books it, in the update that shuts them for good. What is
 * left is only their last totals and payments, which `finishClosing` writes out before the record goes.
 */
const closingStages = (now = Date.now()): UpdateQuery<EconomyAccount>[] => [
	{
		$set: {
			...bookedStage("account-closed", { $multiply: [LIQUID, -1] }, now),
			...stagedAs("property", "account-closed", { $multiply: [PROPERTY, -1] }, now),
			wallet: 0,
			bank: 0,
			house: null,
			businesses: [],
			shut: "closing" satisfies AccountShut,
		},
	},
];

const CLOSING = { updatePipeline: true, ...DURABLE } as const;

/**
 * Gives a note's money back to its sender, unless it had already arrived. The note is marked first and the receiver's
 * `mark` changed after it, so a delivery that saw the note still owed is refused and a later one sees it returning:
 * from there on the receiver's `settled` says for good which of the two happened.
 */
async function giveBack(guildId: string, fromId: string, note: OwedNote): Promise<void> {
	await Economy.updateOne(
		{ guildId, userId: fromId, "owed.id": note.id },
		{ $set: { "owed.$.returning": true } },
		{ ...QUIET, ...DURABLE },
	).exec();
	await Economy.updateOne(
		{ guildId, userId: note.toId },
		{ $set: { mark: randomUUID() } },
		{ ...QUIET, ...DURABLE },
	).exec();
	const arrived = (await receiverOf(guildId, note.toId))?.settled?.includes(note.id) === true;
	if (arrived) {
		await clearNote(guildId, fromId, note);
		await forgetSettled(guildId, note.toId, note.id);
		return;
	}
	await refund(guildId, fromId, note);
}

/**
 * A locked sender cannot be paid yet, so the note becomes one to themselves and waits for the unlock; it can no longer
 * name whoever is going away. One that is closing has nowhere to be paid, and the note ends with the account.
 */
async function refund(guildId: string, fromId: string, note: OwedNote): Promise<void> {
	const owed = { $elemMatch: { id: note.id, returning: true } };
	const book = booked("wallet", { "payment-returned": note.amount });
	const held = heldAs({ "payment-returned": -note.amount });
	for (let attempt = 0; attempt < DELIVERY_TRIES; attempt += 1) {
		const paid = await Economy.updateOne(
			{ guildId, userId: fromId, ...OPEN, owed },
			{ $inc: { ...book.$inc, ...held.$inc }, $set: book.$set, $pull: { owed: { id: note.id } } },
			DURABLE,
		).exec();
		if (paid.modifiedCount === 1) return;
		const kept = await Economy.updateOne(
			{ guildId, userId: fromId, shut: "locked", owed },
			{ $set: { "owed.$.toId": fromId } },
			{ ...QUIET, ...DURABLE },
		).exec();
		if (kept.matchedCount === 1) return;
		await clearNote(guildId, fromId, note, "held-closed", { shut: "closing", owed });
		if ((await noteState(guildId, note.id)) === "gone") return;
	}
	throw new Error("A payment could not be returned yet. It is kept and tried again.");
}

/** Money on its way to an account that is going away returns to whoever sent it. */
async function returnIncoming(guildId: string, userId: string): Promise<void> {
	const senders = await Economy.find({ guildId, "owed.toId": userId })
		.select("userId owed")
		.read(settled.read)
		.lean<Pick<EconomyAccount, "userId" | "owed">[]>()
		.exec();
	for (const sender of senders) {
		for (const note of sender.owed ?? []) if (note.toId === userId) await giveBack(guildId, sender.userId, note);
	}
}

const CLOSING_ROUNDS = 5;

/**
 * Writes out a closing account's last totals and payments and deletes it, only while nothing is waiting on it. Safe to
 * run again after a crash anywhere: the writer does, and so does whoever needs the account next.
 */
export async function finishClosing(guildId: string, userId: string): Promise<void> {
	for (let round = 0; round < CLOSING_ROUNDS; round += 1) {
		// Before its own payments, so two closing accounts that owe each other cannot wait on one another.
		await returnIncoming(guildId, userId);
		const account = await Economy.findOne({ guildId, userId, shut: "closing" }).lean<EconomyAccount>().exec();
		if (account === null) return;
		// A locked server pays nobody, so what this account still owed there ends with it.
		if (await economyLocked(guildId)) await dropPayments(account);
		else await finishPayments(account);
		await flushWaiting(accountHolder(account));
		const gone = await Economy.deleteOne(
			{
				guildId,
				userId,
				shut: "closing",
				...NOTHING_WAITING,
				"owed.0": { $exists: false },
				"settled.0": { $exists: false },
			},
			DURABLE,
		).exec();
		if (gone.deletedCount === 1) return;
	}
	throw new Error("An account could not be deleted yet: payments on it kept arriving. It is tried again.");
}

/**
 * Closes an account its owner asked to close, only while it is as it was read, so a reward claimed meanwhile cannot be
 * forgotten. What was paid once is written down before the account goes, so a restart in between loses nothing.
 */
export async function closeAccount(account: EconomyAccount): Promise<boolean> {
	const { guildId, userId } = account;
	await refuseWhileLocked(guildId);
	await EconomyClosureEntry.updateOne(
		{ guildId, userId },
		{
			$set: {
				achievements: account.achievements ?? [],
				quests: account.quests ?? null,
				goal: account.goal ?? null,
				lastGoal: account.lastGoal ?? null,
			},
		},
		{ upsert: true },
	).exec();
	// `updatedAt` counts in milliseconds, so the balances are compared as well.
	const { updatedAt, wallet, bank } = account;
	const shut = await Economy.updateOne(
		{ guildId, userId, ...OPEN, updatedAt, wallet, bank },
		closingStages(),
		CLOSING,
	).exec();
	if (shut.modifiedCount === 0) return false;
	await finishClosing(guildId, userId);
	return true;
}

/** An administrator's wipe, which starts the member off afresh, so what they closed before is forgotten too. */
export async function deleteAccount(guildId: string, userId: string): Promise<boolean> {
	await refuseWhileLocked(guildId);
	const shut = await Economy.updateOne({ guildId, userId, shut: { $ne: "closing" } }, closingStages(), CLOSING).exec();
	await finishClosing(guildId, userId);
	await EconomyClosureEntry.deleteOne({ guildId, userId }).exec();
	return shut.modifiedCount > 0;
}

/** Empties and shuts every account in a server in one step each, then deletes them; answers how many there were. */
export async function deleteAccounts(guildId: string): Promise<number> {
	await refuseWhileLocked(guildId);
	const shut = await Economy.updateMany({ guildId, shut: { $ne: "closing" } }, closingStages(), CLOSING).exec();
	// Payments between accounts that are all going have nobody left to reach.
	const owing = Economy.find({ guildId, shut: "closing", "owed.0": { $exists: true } })
		.select("guildId userId owed")
		.lean<EconomyAccount[]>()
		.cursor();
	for await (const account of owing) await dropPayments(account);
	const left = Economy.find({ guildId, shut: "closing" }).select("userId").lean<{ userId: string }[]>().cursor();
	for await (const { userId } of left) await finishClosing(guildId, userId);
	return shut.modifiedCount;
}

/** Delete my data's part: every account the person has, a locked server's included, and every note that names them. */
export async function eraseAccounts(userId: string): Promise<void> {
	for (let round = 0; round < CLOSING_ROUNDS; round += 1) {
		await Economy.updateMany({ userId, shut: { $ne: "closing" } }, closingStages(), CLOSING).exec();
		const servers = new Set([
			...(await Economy.distinct("guildId", { userId }).exec()),
			...(await Economy.distinct("guildId", { "owed.toId": userId }).exec()),
		]);
		// Asked again after each round, since a payment already on its way can open an account for them once more.
		if (servers.size === 0) return;
		for (const guildId of servers) await finishClosing(guildId, userId);
	}
	throw new Error("An account kept being opened again while it was being erased.");
}

const UNWRITTEN = {
	...NOTHING_WAITING,
	"owed.0": { $exists: false },
	"settled.0": { $exists: false },
	shut: { $ne: "closing" as const },
};

/** Finishes everything one account has on its way, and takes it off the writer's list once nothing is. */
export async function writeAccount(account: EconomyAccount): Promise<void> {
	const { guildId, userId } = account;
	if (account.shut === "closing") {
		await finishClosing(guildId, userId);
		return;
	}
	await finishPayments(account);
	await flushWaiting(accountHolder(account));
	await Economy.updateOne(
		{ guildId, userId, ...UNWRITTEN },
		{ $unset: { unwritten: 1, owed: 1, settled: 1 } },
		QUIET,
	).exec();
}

/** Every account with something on its way, leaving a locked server alone. */
function unwrittenAccounts(): AsyncIterable<EconomyAccount> {
	return Economy.find({ unwritten: true, shut: { $ne: "locked" } })
		.select("guildId userId shut owed settled")
		.lean<EconomyAccount[]>()
		.cursor();
}

export interface TotalsPass {
	written: number;
	failed: { guildId: string; error: unknown }[];
}

/** One pass of the writer. A record that fails is kept as it is for the next pass and never holds up the others. */
export async function writeWaitingTotals(): Promise<TotalsPass> {
	const pass: TotalsPass = { written: 0, failed: [] };
	const attempt = async (guildId: string, write: () => Promise<void>): Promise<void> => {
		try {
			await write();
			pass.written += 1;
		} catch (error) {
			pass.failed.push({ guildId, error });
		}
	};
	for await (const account of unwrittenAccounts()) await attempt(account.guildId, () => writeAccount(account));
	const locked = await lockedGuilds();
	for (const guildId of await closingLotteries(locked)) await attempt(guildId, () => finishLottery(guildId));
	for (const holder of await unwrittenHoldings(locked)) await attempt(holder.guildId, () => writeHolding(holder));
	await forgetFinishedBatches();
	return pass;
}
