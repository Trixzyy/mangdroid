import { randomUUID } from "node:crypto";
import { type PipelineStage } from "mongoose";
import { MINUTE_MS } from "@config/constants";
import {
	type Activity,
	type HeldSource,
	MONEY_SOURCES,
	type MoneyIn,
	type MoneyOut,
	type MoneySource,
	PAIRED_SOURCES,
	type PropertySource,
} from "@config/moneySources";
import {
	type Bookkeeping,
	type Keeper,
	type MoneySum,
	type OwedNote,
	type Placing,
} from "@database/models/moneyBook.schema";

/** The parts of an update that move money, each with the line the server's daily record will add up. */

/** Every update that changes a balance matches only an account that is open, so a lock holds whatever read it first. */
export const OPEN = { shut: null } as const;

/** Written the way the driver waits for: a step the next one relies on must not be undone by a change of primary. */
export const DURABLE = { writeConcern: { w: "majority" as const } };

export type Purse = "wallet" | "bank";

export type MoneyParts = Partial<Record<MoneySource, number>>;

export interface Booked {
	$inc: Record<string, number>;
	$set: { unwritten?: true };
}

/** The UTC day a change counts towards, which is the day quests go by too. */
export function moneyDay(now: number = Date.now()): string {
	return new Date(now).toISOString().slice(0, 10);
}

function refuseWrongWay(source: MoneySource, amount: number): void {
	const { flow } = MONEY_SOURCES[source];
	const wrong = !Number.isFinite(amount) || (flow === "in" && amount < 0) || (flow === "out" && amount > 0);
	if (wrong) throw new Error(`Refused to book ${String(amount)} as ${source}, which only goes ${flow}.`);
}

/**
 * The `$inc` and `$set` that change one purse and add the same amounts to the account's waiting totals. They have to
 * go in one update, so a balance can never move without its line, nor a line be written for a balance that did not.
 */
export function booked(purse: Purse, parts: MoneyParts, now: number = Date.now()): Booked {
	const $inc: Record<string, number> = {};
	let delta = 0;
	for (const [source, amount] of Object.entries(parts) as [MoneySource, number][]) {
		refuseWrongWay(source, amount);
		if (amount === 0) continue;
		const line = `waiting.${moneyDay(now)}.money.${source}`;
		$inc[`${line}.amount`] = amount;
		$inc[`${line}.count`] = 1;
		delta += amount;
	}
	if (Object.keys($inc).length === 0) return { $inc: { [purse]: 0 }, $set: {} };
	return { $inc: { [purse]: delta, ...$inc }, $set: { unwritten: true } };
}

type Kept = "held" | "property";
type Parts<K extends Kept> = Partial<Record<K extends "held" ? HeldSource : PropertySource, number>>;

function lines(parts: Partial<Record<string, number>>): [source: string, amount: number][] {
	return Object.entries(parts).filter((line): line is [string, number] => {
		if (!Number.isFinite(line[1])) throw new Error(`Refused to book ${String(line[1])} as ${line[0]}.`);
		return line[1] !== 0;
	});
}

/** The lines for a change to held money or property, for the update that makes the change. */
export function bookedAs<K extends Kept>(kind: K, parts: Parts<K>, now: number = Date.now()): Booked {
	const $inc: Record<string, number> = {};
	for (const [source, amount] of lines(parts)) {
		$inc[`waiting.${moneyDay(now)}.${kind}.${source}.amount`] = amount;
		$inc[`waiting.${moneyDay(now)}.${kind}.${source}.count`] = 1;
	}
	return { $inc, $set: Object.keys($inc).length === 0 ? {} : { unwritten: true } };
}

export const heldAs = (parts: Parts<"held">, now?: number): Booked => bookedAs("held", parts, now);

const HELD_ELSEWHERE = new Set<string>(PAIRED_SOURCES);

const partsOf = ({ parts, into, amount }: OwedNote): MoneyParts => parts ?? { [into]: amount };

const heldParts = (parts: MoneyParts): Parts<"held"> =>
	Object.fromEntries(Object.entries(parts).filter(([source]) => HELD_ELSEWHERE.has(source)));

/**
 * A payout for the update that takes it off a record, which goes on holding the money until it has arrived. Pushed
 * together with whatever makes a second one impossible, such as the member leaving the crew.
 */
export function owing(toId: string, parts: Partial<Record<MoneyIn, number>>): OwedNote {
	const paid = lines(parts) as [MoneyIn, number][];
	for (const [source, amount] of paid) refuseWrongWay(source, amount);
	const [first] = paid;
	if (first === undefined) throw new Error("Refused to owe somebody nothing.");
	const amount = lines(heldParts(parts)).reduce((sum, [, held]) => sum + held, 0);
	return {
		id: randomUUID(),
		toId,
		amount,
		into: first[0],
		...(paid.length === 1 && amount === first[1] ? {} : { parts: Object.fromEntries(paid) }),
	};
}

/** Money an account gives to a game, or that Mango takes for the stash. */
export interface Placement {
	guildId: string;
	userId: string;
	amount: number;
	into: Keeper;
	/** The bounty's own id, since a server can have several. */
	id?: string;
	/** What it is booked as when it leaves, and when it comes back because the game would not take it. */
	out: MoneyOut & HeldSource;
	back: MoneyIn;
	purse?: Purse;
	/** What else the record must still be, so nothing goes into the game that followed the one it was for. */
	only?: object;
}

/** How long whoever took the money has to put it in, before the writer takes it that they stopped and gives it back. */
const PLACING_MS = MINUTE_MS;

/** A note for the update that takes the money, which the account goes on holding until the game has it. */
export function placed({ userId, amount, into, id, out, back, purse = "wallet" }: Placement): OwedNote {
	const placing: Placing = { into, as: out, purse, ...(id === undefined ? {} : { id }) };
	return { id: randomUUID(), toId: userId, amount, into: back, placing, retryAt: Date.now() + PLACING_MS };
}

/** The same for the stash, which refuses nothing, so the writer may finish it at any time and nothing comes back. */
export function forStash(userId: string, amount: number, as: "stash-catch" | "stash-robbed"): OwedNote {
	const placing: Placing = { into: "stash", as, purse: "wallet" };
	return { id: randomUUID(), toId: userId, amount, into: "payment-returned", placing };
}

/** What a payment books on the account it arrives in. */
export const arriving = (note: OwedNote): Booked => booked("wallet", partsOf(note));

/** What the record that owed it books once it is over: paid in unless `as` says it ended otherwise. */
export function settledAs(note: OwedNote, as?: "held-closed"): Booked {
	if (as !== undefined) return heldAs({ [as]: -note.amount });
	if (note.placing !== undefined) {
		// The game booked the same line as it took the money in, so this one is taken off again, count and all.
		const line = `waiting.${moneyDay()}.held.${note.placing.as}`;
		return { $inc: { [`${line}.amount`]: -note.amount, [`${line}.count`]: -1 }, $set: { unwritten: true } };
	}
	const held = heldParts(partsOf(note)) as Record<string, number>;
	return heldAs(Object.fromEntries(Object.entries(held).map(([source, amount]) => [source, -amount])));
}

/** The same for a record that is only just being made. */
export function openedHolding(parts: Parts<"held">, now: number = Date.now()): Bookkeeping {
	const held = Object.fromEntries(
		lines(parts).map(([source, amount]) => [source, { amount, count: 1 } satisfies MoneySum]),
	);
	return Object.keys(held).length === 0 ? {} : { waiting: { [moneyDay(now)]: { held } }, unwritten: true };
}

/** The same for an update written as a pipeline, whose amount is worked out from the record as it stands. */
export function stagedAs(
	kind: "money" | Kept,
	source: MoneySource | HeldSource,
	amount: unknown,
	now: number = Date.now(),
): Record<string, unknown> {
	const line = `waiting.${moneyDay(now)}.${kind}.${source}`;
	return {
		[`${line}.amount`]: { $add: [{ $ifNull: [`$${line}.amount`, 0] }, amount] },
		// Taking out what a record holds or owns is often taking nothing, which is not a change to count.
		[`${line}.count`]: {
			$add: [{ $ifNull: [`$${line}.count`, 0] }, kind === "money" ? 1 : { $cond: [{ $eq: [amount, 0] }, 0, 1] }],
		},
		unwritten: true,
	};
}

export const bookedStage = (source: MoneySource, amount: unknown, now?: number): Record<string, unknown> =>
	stagedAs("money", source, amount, now);

/**
 * A pipeline that changes a record and books whatever that did to what it holds, which `held` works out. For taking out
 * what a record holds for somebody without knowing beforehand how much that is.
 */
export function rebooked(
	held: object,
	source: HeldSource,
	change: object,
	now: number = Date.now(),
): (PipelineStage.Set | PipelineStage.Unset)[] {
	return [
		{ $set: { heldBefore: held } },
		{ $set: change },
		{ $set: stagedAs("held", source, { $subtract: [held, "$heldBefore"] }, now) },
		{ $unset: "heldBefore" },
	];
}

/** Counts one finished activity towards the server's activity record; empty for a deed that is not one of them. */
export function countedActivity(activity: Activity | null, amount: number, day: string): Booked {
	if (activity === null) return { $inc: {}, $set: {} };
	return { $inc: { [`waiting.${day}.did.${activity}`]: amount }, $set: { unwritten: true } };
}
