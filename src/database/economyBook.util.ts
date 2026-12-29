import { type Activity, MONEY_SOURCES, type MoneySource } from "@config/moneySources";

/** The parts of an account's update that move money, each with the line the server's daily record will add up. */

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

/** The same for an update written as a pipeline, whose amount is worked out from the account as it stands. */
export function bookedStage(source: MoneySource, amount: unknown, now: number = Date.now()): Record<string, unknown> {
	const line = `waiting.${moneyDay(now)}.money.${source}`;
	return {
		[`${line}.amount`]: { $add: [{ $ifNull: [`$${line}.amount`, 0] }, amount] },
		[`${line}.count`]: { $add: [{ $ifNull: [`$${line}.count`, 0] }, 1] },
		unwritten: true,
	};
}

/** Counts one finished activity towards the server's activity record; empty for a deed that is not one of them. */
export function countedActivity(activity: Activity | null, amount: number, day: string): Booked {
	if (activity === null) return { $inc: {}, $set: {} };
	return { $inc: { [`waiting.${day}.did.${activity}`]: amount }, $set: { unwritten: true } };
}
