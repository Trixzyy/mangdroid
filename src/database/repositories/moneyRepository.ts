import { randomUUID } from "node:crypto";
import { type UpdateQuery } from "mongoose";
import { DAY_MS, ECONOMY, SECOND_MS } from "@config/constants";
import { type MoneyIn, type MoneyOut } from "@config/moneySources";
import { UserFacingError } from "@core/errors";
import { isDuplicateKey } from "@database/duplicateKey.util";
import {
	arriving,
	booked,
	bookedStage,
	DURABLE,
	heldAs,
	type MoneyParts,
	OPEN,
	placed,
	type Placement,
	type Purse,
	settledAs,
	stagedAs,
} from "@database/economyBook.util";
import { type AccountShut, Economy, type EconomyAccount } from "@database/models/economy.schema";
import { type EconomyClosure, EconomyClosureEntry } from "@database/models/economyClosure.schema";
import { type OwedNote, type Placing } from "@database/models/moneyBook.schema";
import { LIQUID, PROPERTY } from "@database/moneyHeld.util";
import {
	accountHolder,
	flushWaiting,
	forgetFinishedBatches,
	hasRoom,
	type Holder,
	type HolderRecord,
	keeperOf,
	NOTHING_WAITING,
	OWED_LIMIT,
	PAYERS,
	unwrittenHoldings,
} from "@database/repositories/economyDayRepository";
import { economyLocked, lockedGuilds, refuseWhileLocked } from "@database/repositories/economyLockRepository";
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
	await Economy.updateOne({ guildId, userId, shut: "opening" }, { $unset: { shut: 1, openedFor: 1 } }, QUIET).exec();
	const { shut: _opening, openedFor: _payout, ...open } = account;
	return open;
}

/** Whether a payment is still on its way, wherever it is written. */
async function stillOwed(guildId: string, noteId: string): Promise<boolean> {
	for (const records of [...PAYERS, accountHolder({ guildId, userId: "" }).records]) {
		if ((await noteState({ records, guildId, where: {} }, noteId)) === "owed") return true;
	}
	return false;
}

/**
 * Takes away an account that was opened for a payout which had ended by then, as one does when its receiver's data is
 * deleted while a worker is about to pay. Nobody has used it: whoever does lets it in, and it is theirs.
 */
async function closeUnused({ guildId, userId, openedFor }: EconomyAccount): Promise<boolean> {
	if (openedFor === undefined || (await stillOwed(guildId, openedFor))) return false;
	await Economy.updateOne(
		{ guildId, userId, openedFor, shut: { $in: ["opening", "locked"] } },
		closingStages(),
		CLOSING,
	).exec();
	await finishClosing(guildId, userId);
	return true;
}

/** Opens an account on first use; one closed here before gets no second starting wallet, achievement or quest reward. */
export async function getOrCreateAccount(guildId: string, userId: string): Promise<EconomyAccount> {
	const account = await openAccount(guildId, userId);
	const ready = account.shut === "opening" ? await letIn(account) : account;
	return (await current(ready)) ?? ready;
}

/** Opens one to pay into. The payout is looked at again after the account is there, since it may have ended meanwhile. */
async function openForPayout(guildId: string, { id, toId }: OwedNote): Promise<void> {
	const account = await openAccount(guildId, toId, id);
	if (account.shut === "opening" && !(await closeUnused(account))) await letIn(account);
}

async function openAccount(guildId: string, userId: string, openedFor?: string): Promise<EconomyAccount> {
	let existing = await findAccount(guildId, userId);
	if (existing?.shut === "closing") {
		await finishClosing(guildId, userId);
		existing = await findAccount(guildId, userId);
	}
	if (existing !== null) return existing;

	const closure = await findClosure(guildId, userId);
	const startingWallet = closure === null ? (await getTuning(guildId)).startingWallet : 0;
	const starting = booked("wallet", { "starting-money": startingWallet + ECONOMY.startingBank });
	return (await Economy.findOneAndUpdate(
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
				// Found by the writer when a stop leaves it before the payout was looked at again.
				...(openedFor === undefined ? {} : { openedFor, unwritten: true }),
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
	/** Takes nothing from somebody still protected at `now`, and protects them until `until` with the update that takes. */
	protect?: { now: Date; until: Date };
}

/** Matches an account that can be robbed at `now`. */
export const unprotectedAt = (now: Date): object => ({
	$or: [
		{ robberyProtectedUntil: { $exists: false } },
		{ robberyProtectedUntil: null },
		{ robberyProtectedUntil: { $lte: now } },
	],
});

/** The day's total is checked in the update that takes the money, so two transfers at once cannot both fit under it. */
async function takeForNote(payment: Payment, note: OwedNote): Promise<EconomyAccount | null> {
	const { guildId, fromId, amount, out, daily, protect } = payment;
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

	if (protect !== undefined) return take(unprotectedAt(protect.now), {}, { robberyProtectedUntil: protect.until });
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
		await deliver(accountHolder({ guildId, userId: fromId }), note);
		return { from, arrived: true };
	} catch {
		// Failing here would tell the sender nothing moved, when the note already promises that it will.
		return { from, arrived: false };
	}
}

const FINE_TRIES = 5;

/**
 * Takes a fine from the wallet and then the bank, or all there is when that is less, in one update that never goes below
 * zero. `toId` gets it the way a transfer arrives; without one it is gone.
 */
export async function takeFine(
	guildId: string,
	userId: string,
	fine: number,
	toId: string | null,
): Promise<{ from: EconomyAccount; paid: number; fromBank: number } | null> {
	refuseNegative(fine);
	for (let attempt = 0; attempt < FINE_TRIES; attempt += 1) {
		const account = await findAccount(guildId, userId);
		if (account === null) return null;
		const paid = Math.min(fine, Math.max(0, account.wallet) + Math.max(0, account.bank));
		if (paid === 0) return { from: account, paid, fromBank: 0 };

		const fromWallet = Math.min(paid, Math.max(0, account.wallet));
		const out = toId === null ? "robbery-fine" : "compensation-paid";
		const book = booked("wallet", { [out]: -paid });
		const note: OwedNote | null =
			toId === null ? null : { id: randomUUID(), toId, amount: paid, into: "compensation-received" };
		const held = note === null ? { $inc: {} } : heldAs({ "compensation-paid": paid });
		const from = await Economy.findOneAndUpdate(
			{ guildId, userId, ...OPEN, wallet: { $gte: fromWallet }, bank: { $gte: paid - fromWallet } },
			{
				$inc: { ...book.$inc, ...held.$inc, wallet: -fromWallet, bank: fromWallet - paid },
				$set: book.$set,
				...(note === null ? {} : { $push: { owed: note } }),
			},
			{ ...LEAN, ...DURABLE },
		)
			.lean<EconomyAccount>()
			.exec();
		if (from !== null) {
			if (note !== null) await payOut(accountHolder({ guildId, userId }), note);
			return { from, paid, fromBank: paid - fromWallet };
		}
		await refuseWhileLocked(guildId);
	}
	return null;
}

/**
 * Pays what a record has just been made to owe. False when that could not be finished now: the record still has it, and
 * the writer pays it later, so nobody else may.
 */
export async function payOut(from: Holder, note: OwedNote): Promise<boolean> {
	try {
		await deliver(from, note);
		return true;
	} catch {
		return false;
	}
}

/** Read as the whole replica set agrees it is, since what these reads find is what makes paying twice impossible. */
const settled = { read: "primary", concern: "majority" } as const;

type Receiver = Pick<EconomyAccount, "settled" | "mark" | "shut"> & { _id: unknown };

/** Where a note's money is going: somebody's account, or the game it was given for. */
const receiving = (guildId: string, { toId, placing }: OwedNote): Holder =>
	placing === undefined ? accountHolder({ guildId, userId: toId }) : keeperOf(guildId, placing);

async function receiverOf({ records, where }: Holder): Promise<Receiver | null> {
	return records
		.findOne(where)
		.select("settled mark shut")
		.read(settled.read)
		.readConcern(settled.concern)
		.lean<Receiver>()
		.exec();
}

type NoteState = "owed" | "returning" | "gone";

async function noteState({ records, guildId }: Holder, noteId: string): Promise<NoteState> {
	const payer = await records
		.findOne({ guildId, "owed.id": noteId })
		.select("owed")
		.read(settled.read)
		.readConcern(settled.concern)
		.lean<Pick<HolderRecord, "owed">>()
		.exec();
	const note = payer?.owed?.find((owed) => owed.id === noteId);
	if (note === undefined) return "gone";
	return note.returning === true ? "returning" : "owed";
}

const DELIVERY_TRIES = 60;

/**
 * Pays one owed note in at most once, and clears it. The receiver is read before the note: its id leaves `settled` only
 * after the note is gone, so a note still owed whose id is not there has not been paid in, and one paid in since changed
 * `mark`, which refuses this write. How many are outstanding, and how old they are, makes no difference.
 */
export async function deliver(from: Holder, note: OwedNote): Promise<void> {
	if (note.placing !== undefined) {
		await finishPlacing(from, note, note.placing);
		return;
	}
	const { guildId } = from;
	const to = receiving(guildId, note);
	for (let attempt = 0; attempt < DELIVERY_TRIES; attempt += 1) {
		const receiver = await receiverOf(to);
		const state = await noteState(from, note.id);
		if (state === "gone") return;
		if (state === "returning") {
			await giveBack(from, note);
			return;
		}
		if (receiver === null || receiver.shut === "opening" || receiver.shut === "closing") {
			if (receiver === null && note.onlyIfOpen === true) {
				await giveBack(from, note);
				return;
			}
			if (receiver?.shut === "closing") await finishClosing(guildId, note.toId);
			else await openForPayout(guildId, note);
			continue;
		}
		if (!(receiver.settled ?? []).includes(note.id)) {
			const book = arriving(note);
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
		await settle(from, to, note);
		return;
	}
	throw new Error("An account was too busy to pay into. The payment is kept and tried again.");
}

/** Clears a note that is over, and books the money as no longer held: paid in unless `as` says it ended otherwise. */
async function clearNote(from: Holder, note: OwedNote, as?: "held-closed", where: object = {}): Promise<void> {
	const book = settledAs(note, as);
	await from.records
		.updateOne(
			{ ...from.where, "owed.id": note.id, ...where },
			{ $pull: { owed: { id: note.id } }, $inc: book.$inc, $set: book.$set },
			{ ...QUIET, ...DURABLE },
		)
		.exec();
}

/** Only ever called for a note known to be gone, which is the acknowledgement that lets its id be forgotten. */
async function forgetSettled({ records, where }: Holder, noteId: string): Promise<void> {
	await records
		.updateOne(
			{ ...where, settled: noteId },
			{ $pull: { settled: noteId }, $set: { mark: randomUUID() } },
			{ ...QUIET, ...DURABLE },
		)
		.exec();
}

/** Ends a note whose money is known to be in, in the one order that lets nothing be paid twice. */
async function settle(from: Holder, to: Holder, note: OwedNote): Promise<void> {
	await clearNote(from, note);
	await forgetSettled(to, note.id);
}

/** What the update that takes placed money in asks for and records: the read it was decided on, and the note's id. */
export interface Accepting {
	where: object;
	$push: { settled?: string };
}

const accepting = ({ _id, mark }: Receiver, { id }: OwedNote, only?: object): Accepting => ({
	where: {
		...only,
		_id,
		mark: mark ?? null,
		settled: { $ne: id },
		[`settled.${String(OWED_LIMIT - 1)}`]: { $exists: false },
	},
	$push: { settled: id },
});

/**
 * Has a game take a note's money in, at most once; null when it would not, or when the note was given back first. The
 * same proof as `deliver`: the record is read before the note, and an id leaves `settled` only after its note is gone
 * and changes `mark` as it does, so whoever wakes up with an older read is refused.
 */
async function takeIn<T>(
	from: Holder,
	note: OwedNote,
	accept: (on: Accepting) => Promise<T | null>,
	only?: object,
	open?: () => Promise<void>,
): Promise<T | null> {
	const to = receiving(from.guildId, note);
	for (let attempt = 0; attempt < DELIVERY_TRIES; attempt += 1) {
		const there = await receiverOf(to);
		if (there === null) {
			if (open === undefined) return null;
			await open();
			continue;
		}
		if ((await noteState(from, note.id)) !== "owed") return null;
		const taken = await accept(accepting(there, note, only));
		if (taken !== null) return taken;
		// Refused by the game itself, unless the record changed hands in between.
		const now = await receiverOf(to);
		if (now?.mark === there.mark && String(now?._id) === String(there._id)) return null;
	}
	return null;
}

export type Placed<T> = { outcome: "placed"; record: T } | { outcome: "short" } | { outcome: "refused" };

/**
 * Moves money from an account into a game. It leaves together with a note of what it is for, `accept` puts it in under
 * the note's id, and only then is the note cleared. When the game refuses it, or a stop leaves nobody to put it in,
 * it goes back where it came from, once. `open` makes the record it is for, when there may be none.
 */
export async function placeMoney<T>(
	placement: Placement,
	accept: (on?: Accepting) => Promise<T | null>,
	open?: () => Promise<void>,
): Promise<Placed<T>> {
	const { guildId, userId, amount, out, purse = "wallet" } = placement;
	refuseNegative(amount);
	const note = placed(placement);
	const from = accountHolder({ guildId, userId });
	const outcome = (record: T | null): Placed<T> =>
		record === null ? { outcome: "refused" } : { outcome: "placed", record };
	// A free ticket, or a raid on an empty bank, moves nothing that could be lost.
	if (amount === 0) return outcome(await accept());

	if (!(await takeForPlacing(from, note, purse, out))) return { outcome: "short" };
	const record = await takeIn(from, note, accept, placement.only, open);
	try {
		if (record === null) await giveBack(from, note);
		else await settle(from, receiving(guildId, note), note);
	} catch {
		// Either way it is decided, and the writer finishes what is left of it.
	}
	return outcome(record);
}

async function takeForPlacing(
	{ guildId, where }: Holder,
	note: OwedNote,
	purse: Purse,
	out: MoneyOut,
): Promise<boolean> {
	const book = booked(purse, { [out]: -note.amount });
	const held = heldAs({ [out]: note.amount });
	const taken = await Economy.updateOne(
		{ ...where, ...OPEN, [purse]: { $gte: note.amount }, ...hasRoom },
		{ $inc: { ...book.$inc, ...held.$inc }, $set: book.$set, $push: { owed: note } },
		DURABLE,
	).exec();
	if (taken.modifiedCount === 1) return true;
	await refuseWhileLocked(guildId);
	if ((await Economy.exists({ ...where, [purse]: { $gte: note.amount }, $nor: [hasRoom] }).exec()) !== null) {
		throw new UserFacingError("Too much of your money is still on its way somewhere. Try again in a few minutes.");
	}
	return false;
}

/**
 * Ends what a stop left of placed money. The game may have taken it, which its `settled` says for good once the note is
 * recalled, and otherwise it goes back: only whoever was joining knew what for. The stash asks nothing, so its money
 * is put in instead.
 */
async function finishPlacing(from: Holder, note: OwedNote, { into, as }: Placing): Promise<void> {
	if (into !== "stash") {
		await giveBack(from, note);
		return;
	}
	const to = receiving(from.guildId, note);
	const book = heldAs({ [as]: note.amount });
	for (let attempt = 0; attempt < DELIVERY_TRIES; attempt += 1) {
		const there = await receiverOf(to);
		if (there === null) {
			await openStash(to);
			continue;
		}
		if (there.settled?.includes(note.id) !== true) {
			const state = await noteState(from, note.id);
			if (state === "gone") return;
			if (state === "returning") {
				await giveBack(from, note);
				return;
			}
			const { where, $push } = accepting(there, note);
			const change = { $inc: { held: note.amount, ...book.$inc }, $push, $set: book.$set };
			if ((await to.records.updateOne(where, change, DURABLE).exec()).modifiedCount !== 1) continue;
		}
		await settle(from, to, note);
		return;
	}
	throw new Error("The stash was too busy to put anything in. It is kept and tried again.");
}

/** Made before anything goes in, so money is only ever added to a record whose `mark` was read. */
async function openStash({ records, guildId }: Holder): Promise<void> {
	const stash = { $setOnInsert: { mark: randomUUID() } };
	try {
		await records.updateOne({ guildId }, stash, { upsert: true, setDefaultsOnInsert: true, ...DURABLE }).exec();
	} catch (error) {
		if (!isDuplicateKey(error)) throw error;
	}
}

/**
 * Clears the payouts an account was paid and whose record still has them, which is all a stop in between leaves to do.
 * Before an account goes: without its ids, the same payout would be paid again.
 */
async function acknowledgePayouts(account: Pick<EconomyAccount, "guildId" | "userId" | "settled">): Promise<void> {
	const { guildId } = account;
	if ((account.settled ?? []).length === 0) return;
	// Read again as the whole replica set agrees it is, since a note cleared too early is money lost.
	for (const id of (await receiverOf(accountHolder(account)))?.settled ?? []) {
		for (const records of PAYERS) {
			const payer = await records
				.findOne({ guildId, "owed.id": id })
				.select("owed")
				.read(settled.read)
				.readConcern(settled.concern)
				.lean<Pick<HolderRecord, "owed"> & { _id: unknown }>()
				.exec();
			const note = payer?.owed?.find((owed) => owed.id === id);
			if (payer !== null && note !== undefined) await clearNote({ records, guildId, where: { _id: payer._id } }, note);
		}
	}
}

/** Forgets the ids whose notes are gone, wherever those were. */
async function forgetArrived(account: Pick<EconomyAccount, "guildId" | "userId" | "settled">): Promise<void> {
	await acknowledgePayouts(account);
	for (const id of account.settled ?? []) {
		if ((await noteState(accountHolder(account), id)) === "gone") await forgetSettled(accountHolder(account), id);
	}
}

/** The same for a record that took money in, whose notes are all on accounts. */
async function forgetTakenIn(holder: Holder): Promise<void> {
	const { guildId } = holder;
	for (const id of (await receiverOf(holder))?.settled ?? []) {
		if ((await noteState(accountHolder({ guildId, userId: "" }), id)) === "gone") await forgetSettled(holder, id);
	}
}

/** Delivers what an account still owes and forgets the ids whose notes are gone. */
async function finishPayments(account: EconomyAccount): Promise<void> {
	for (const note of account.owed ?? []) await deliver(accountHolder(account), note);
	await forgetArrived(account);
}

/** Ends what a closing account still owes with nobody paid, apart from a payment that had already arrived. */
async function dropPayments(account: Pick<EconomyAccount, "guildId" | "userId" | "owed" | "settled">): Promise<void> {
	const { guildId, userId, owed } = account;
	await acknowledgePayouts(account);
	for (const note of owed ?? []) {
		const from = accountHolder(account);
		if (note.placing !== undefined) {
			// Whoever was putting it in may still be at it, unlike a payment, which only the writer delivers.
			if (!(await recall(from, note))) await clearNote(from, note, "held-closed");
			continue;
		}
		const arrived = (await receiverOf(receiving(guildId, note)))?.settled?.includes(note.id) === true;
		await clearNote(from, note, arrived ? undefined : "held-closed");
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
 * Takes a note back from delivery, and answers whether it had already arrived. The note is marked first and the
 * receiver's `mark` changed after it, so a delivery that saw the note still owed is refused and a later one sees it
 * returning: from there on the receiver's `settled` says for good which of the two happened.
 */
async function recall(from: Holder, note: OwedNote): Promise<boolean> {
	const to = receiving(from.guildId, note);
	await from.records
		.updateOne({ ...from.where, "owed.id": note.id }, { $set: { "owed.$.returning": true } }, { ...QUIET, ...DURABLE })
		.exec();
	await to.records.updateOne(to.where, { $set: { mark: randomUUID() } }, { ...QUIET, ...DURABLE }).exec();
	const arrived = (await receiverOf(to))?.settled?.includes(note.id) === true;
	if (arrived) await settle(from, to, note);
	return arrived;
}

/** Gives a note's money back to whoever sent it. A payout has nobody to go back to, so it ends, booked as such. */
async function giveBack(from: Holder, note: OwedNote): Promise<void> {
	if (await recall(from, note)) return;
	if (from.userId !== undefined) await refund(from, from.userId, note);
	else await clearNote(from, note, "held-closed", { owed: { $elemMatch: { id: note.id, returning: true } } });
}

/**
 * A locked sender cannot be paid yet, so the note becomes one to themselves and waits for the unlock; it can no longer
 * name whoever is going away. One that is closing has nowhere to be paid, and the note ends with the account.
 */
async function refund(from: Holder, fromId: string, note: OwedNote): Promise<void> {
	const { guildId } = from;
	const owed = { $elemMatch: { id: note.id, returning: true } };
	const back = note.placing === undefined ? "payment-returned" : note.into;
	const book = booked(note.placing?.purse ?? "wallet", { [back]: note.amount });
	const held = heldAs({ [back]: -note.amount });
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
		await clearNote(from, note, "held-closed", { shut: "closing", owed });
		if ((await noteState(from, note.id)) === "gone") return;
	}
	throw new Error("A payment could not be returned yet. It is kept and tried again.");
}

/** Money on its way to an account that is going away returns to whoever sent it. What it gave a game is its own. */
async function returnIncoming(guildId: string, userId: string): Promise<void> {
	const senders = await Economy.find({ guildId, "owed.toId": userId })
		.select("userId owed")
		.read(settled.read)
		.lean<Pick<EconomyAccount, "userId" | "owed">[]>()
		.exec();
	for (const sender of senders) {
		const from = accountHolder({ guildId, userId: sender.userId });
		for (const note of sender.owed ?? []) {
			if (note.toId === userId && note.placing === undefined) await giveBack(from, note);
		}
	}
}

/** Ends every payout on its way to a person whose data is being deleted; one that had arrived counts as paid. */
async function endPayoutsTo(userId: string): Promise<void> {
	for (const records of PAYERS) {
		const payers = await records
			.find({ "owed.toId": userId })
			.select("guildId owed")
			.read(settled.read)
			.lean<(HolderRecord & { _id: unknown })[]>()
			.exec();
		for (const { _id, guildId, owed } of payers) {
			const from: Holder = { records, guildId, where: { _id } };
			for (const note of owed ?? []) if (note.toId === userId) await giveBack(from, note);
		}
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
		.select("guildId userId owed settled")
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
		await endPayoutsTo(userId);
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

const FIRST_WAIT_MS = 10 * SECOND_MS;
/** Reached after well over an hour of failing, which a database that is away does not count towards. */
const STUCK_TRIES = 10;

export interface Failure {
	error: unknown;
	/** Set once a payment has failed so often that it needs looking at. It is kept, and still tried at least once a day. */
	stuck?: Pick<OwedNote, "id" | "into" | "amount">;
}

/** Leaves a payment that failed for longer each time, so one that never can be paid costs one try a day. */
async function putOff({ records, where }: Holder, note: OwedNote, now: number): Promise<number> {
	const tries = (note.tries ?? 0) + 1;
	const retryAt = now + Math.min(DAY_MS, FIRST_WAIT_MS * 2 ** (tries - 1));
	await records
		.updateOne(
			{ ...where, "owed.id": note.id },
			{ $set: { "owed.$.tries": tries, "owed.$.retryAt": retryAt } },
			{ ...QUIET, ...DURABLE },
		)
		.exec()
		// The database is away, so nothing was tried that could be counted.
		.catch(() => undefined);
	return tries;
}

/** Delivers every payment whose turn it is. One that fails never holds up the others. */
async function deliverDue(from: Holder, owed: readonly OwedNote[] = [], now: number): Promise<Failure[]> {
	const due = owed.filter(({ retryAt }) => (retryAt ?? 0) <= now);
	if (due.length === 0 || (await economyLocked(from.guildId))) return [];
	const failed: Failure[] = [];
	for (const note of due) {
		try {
			await deliver(from, note);
		} catch (error) {
			const { id, into, amount } = note;
			const tries = await putOff(from, note, now);
			failed.push({ error, ...(tries >= STUCK_TRIES ? { stuck: { id, into, amount } } : {}) });
		}
	}
	return failed;
}

/** Finishes everything a record that holds money has on its way, and deletes it once it has ended and nothing is. */
export async function writeHolding(holder: Holder, now: number = Date.now()): Promise<Failure[]> {
	const { records, where, spent } = holder;
	const record = await records.findOne(where).select("owed").lean<Pick<HolderRecord, "owed">>().exec();
	const failed = await deliverDue(holder, record?.owed, now);
	await forgetTakenIn(holder);
	await flushWaiting(holder);
	if (spent !== undefined) await records.deleteOne({ ...where, ...spent, ...NOTHING_WAITING }, DURABLE).exec();
	await records
		.updateOne({ ...where, ...NOTHING_WAITING }, { $unset: { unwritten: 1, owed: 1, settled: 1 } }, QUIET)
		.exec();
	return failed;
}

const UNWRITTEN = {
	...NOTHING_WAITING,
	shut: { $ne: "closing" as const },
};

/** Finishes everything one account has on its way, and takes it off the writer's list once nothing is. */
export async function writeAccount(account: EconomyAccount, now: number = Date.now()): Promise<Failure[]> {
	const { guildId, userId } = account;
	if (account.shut === "closing") {
		await finishClosing(guildId, userId);
		return [];
	}
	if (account.shut === "opening" && (await closeUnused(account))) return [];
	const failed = await deliverDue(accountHolder(account), account.owed, now);
	await forgetArrived(account);
	await flushWaiting(accountHolder(account));
	await Economy.updateOne(
		{ guildId, userId, ...UNWRITTEN },
		{ $unset: { unwritten: 1, owed: 1, settled: 1 } },
		QUIET,
	).exec();
	return failed;
}

/** Every account with something on its way, leaving a locked server alone. */
function unwrittenAccounts(): AsyncIterable<EconomyAccount> {
	return Economy.find({ unwritten: true, shut: { $ne: "locked" } })
		.select("guildId userId shut owed settled openedFor")
		.lean<EconomyAccount[]>()
		.cursor();
}

export interface TotalsPass {
	written: number;
	failed: (Failure & { guildId: string })[];
}

/** One pass of the writer. A record that fails is kept as it is for a later pass and never holds up the others. */
export async function writeWaitingTotals(now: number = Date.now()): Promise<TotalsPass> {
	const pass: TotalsPass = { written: 0, failed: [] };
	const attempt = async (guildId: string, write: () => Promise<Failure[]>): Promise<void> => {
		try {
			const failed = await write();
			for (const failure of failed) pass.failed.push({ guildId, ...failure });
			if (failed.length === 0) pass.written += 1;
		} catch (error) {
			pass.failed.push({ guildId, error });
		}
	};
	for await (const account of unwrittenAccounts()) await attempt(account.guildId, () => writeAccount(account, now));
	for (const holder of await unwrittenHoldings(await lockedGuilds())) {
		await attempt(holder.guildId, () => writeHolding(holder, now));
	}
	await forgetFinishedBatches();
	return pass;
}
