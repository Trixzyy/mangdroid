import { type MoneySource } from "@config/moneySources";
import { Economy, type EconomyAccount, type WaitingTotals } from "@database/models/economy.schema";
import { ActivityDay, MoneyDay } from "@database/models/economyDay.schema";

type Lines = Partial<Record<MoneySource, { amount: number; count: number }>>;

/** Everything booked in a server so far: what its days hold and what its accounts still have waiting. */
export async function bookedIn(guildId: string): Promise<Lines> {
	const all: Lines = {};
	const add = (lines: Lines | undefined): void => {
		for (const [source, sum] of Object.entries(lines ?? {}) as [MoneySource, { amount: number; count: number }][]) {
			const line = (all[source] ??= { amount: 0, count: 0 });
			line.amount += sum.amount;
			line.count += sum.count;
		}
	};
	const accounts = await Economy.find({ guildId }).lean<EconomyAccount[]>().exec();
	const days = await MoneyDay.find({ guildId }).lean().exec();
	for (const day of days) add(day.sources);
	for (const account of accounts) {
		const waiting: WaitingTotals[] = Object.values(account.waiting ?? {});
		const flushing = account.flushing;
		// A batch already on its day is not counted again while the account still holds it.
		const written = flushing !== undefined && days.some((day) => day.applied.includes(flushing.batch));
		if (flushing !== undefined && !written) waiting.push(flushing.totals);
		for (const totals of waiting) add(totals.money);
	}
	return all;
}

export const totalOf = (lines: Lines): number => Object.values(lines).reduce((sum, line) => sum + line.amount, 0);

/** What is in every wallet and bank of a server. */
export async function liquidIn(guildId: string): Promise<number> {
	const accounts = await Economy.find({ guildId }).lean<EconomyAccount[]>().exec();
	return accounts.reduce((sum, account) => sum + account.wallet + account.bank, 0);
}

/** Left behind by nothing: no waiting totals, batches, payments or ids anywhere, on accounts or on days. */
export async function leftovers(): Promise<number> {
	const accounts = await Economy.countDocuments({
		$or: ["waiting", "flushing", "owed", "settled", "unwritten", "shut"].map((field) => ({
			[field]: { $exists: true },
		})),
	}).exec();
	const left = { "applied.0": { $exists: true } };
	return accounts + (await MoneyDay.countDocuments(left).exec()) + (await ActivityDay.countDocuments(left).exec());
}
