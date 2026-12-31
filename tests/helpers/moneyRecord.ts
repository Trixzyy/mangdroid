import mongoose from "mongoose";
import { type HeldSource, type MoneySource, PAIRED_SOURCES, type PropertySource } from "@config/moneySources";
import { Bounty, type BountyRecord } from "@database/models/bounty.schema";
import { Economy, type EconomyAccount } from "@database/models/economy.schema";
import { ActivityDay, MoneyDay } from "@database/models/economyDay.schema";
import { Heist, type HeistRecord } from "@database/models/heist.schema";
import { Lottery, type LotteryRecord } from "@database/models/lottery.schema";
import { MangoStashEntry } from "@database/models/mangoStash.schema";
import { type Bookkeeping, type MoneySum, type WaitingTotals } from "@database/models/moneyBook.schema";
import { CasinoHand, CasinoRound } from "@database/models/retiredCasino.schema";
import { findBusiness } from "@lib/economy/shop.util";

type Lines<S extends string> = Partial<Record<S, MoneySum>>;

export interface Books {
	money: Lines<MoneySource>;
	held: Lines<HeldSource>;
	property: Lines<PropertySource>;
}

/** Written out here rather than asked of the bot, so a mistake in how it counts cannot hide itself. */
async function holders(guildId: string): Promise<{
	accounts: EconomyAccount[];
	heists: HeistRecord[];
	bounties: BountyRecord[];
	lotteries: LotteryRecord[];
	stashes: ({ held: number } & Bookkeeping)[];
}> {
	return {
		accounts: await Economy.find({ guildId }).lean<EconomyAccount[]>().exec(),
		heists: await Heist.find({ guildId }).lean<HeistRecord[]>().exec(),
		bounties: await Bounty.find({ guildId }).lean<BountyRecord[]>().exec(),
		lotteries: await Lottery.find({ guildId }).lean<LotteryRecord[]>().exec(),
		stashes: await MangoStashEntry.find({ guildId }).lean<({ held: number } & Bookkeeping)[]>().exec(),
	};
}

/** Everything booked in a server so far: what its days hold and what its records still have waiting. */
export async function booksOf(guildId: string): Promise<Books> {
	const all: Books = { money: {}, held: {}, property: {} };
	const add = (kind: keyof Books, lines: Lines<string> | undefined): void => {
		const kept: Lines<string> = all[kind];
		for (const [source, sum] of Object.entries(lines ?? {})) {
			if (sum === undefined || sum.amount === 0) continue;
			const line = (kept[source] ??= { amount: 0, count: 0 });
			line.amount += sum.amount;
			line.count += sum.count;
		}
	};
	const { accounts, heists, bounties, lotteries, stashes } = await holders(guildId);
	const days = await MoneyDay.find({ guildId }).lean().exec();
	for (const day of days) {
		add("money", day.sources);
		add("held", day.held);
		add("property", day.property);
	}
	const records: Bookkeeping[] = [...accounts, ...heists, ...bounties, ...lotteries, ...stashes];
	for (const { waiting, flushing } of records) {
		const totals: WaitingTotals[] = Object.values(waiting ?? {});
		// A batch already on its day is not counted again while the record still has it.
		const written = flushing !== undefined && days.some((day) => day.applied.includes(flushing.batch));
		if (flushing !== undefined && !written) totals.push(flushing.totals);
		for (const { money, held, property } of totals) {
			add("money", money);
			add("held", held);
			add("property", property);
		}
	}
	return all;
}

export const bookedIn = async (guildId: string): Promise<Lines<MoneySource>> => (await booksOf(guildId)).money;

export const totalOf = (lines: Lines<string>): number =>
	Object.values(lines).reduce((sum, line) => sum + (line?.amount ?? 0), 0);

/** What is in every wallet and bank of a server. */
export async function liquidIn(guildId: string): Promise<number> {
	return (await wealthIn(guildId)).liquid;
}

/** Everything a server's members own, by looking at each record. */
export async function wealthIn(guildId: string): Promise<{ liquid: number; held: number; property: number }> {
	const { accounts, heists, bounties, lotteries, stashes } = await holders(guildId);
	const sum = (amounts: number[]): number => amounts.reduce((total, amount) => total + amount, 0);
	const payers: Bookkeeping[] = [...accounts, ...heists, ...bounties, ...lotteries, ...stashes];
	return {
		liquid: sum(accounts.flatMap(({ wallet, bank }) => [wallet, bank])),
		held: sum([
			...payers.flatMap(({ owed }) => (owed ?? []).map((note) => note.amount)),
			...heists.flatMap(({ crew, stake, gear }) => [crew.length * stake, gear?.held ?? 0]),
			...bounties.flatMap(({ pot, raid }) => [pot, raid?.pot ?? 0, ...(raid?.crew ?? []).map(({ stake }) => stake)]),
			...lotteries.map(({ prizePool }) => prizePool),
			...stashes.map(({ held }) => held),
		]),
		property: sum(
			accounts.flatMap(({ house, businesses }: Partial<EconomyAccount>) => [
				house?.value ?? 0,
				...(businesses ?? []).map(({ businessId, value }) => value ?? findBusiness(businessId)?.price ?? 0),
			]),
		),
	};
}

export const NO_GAPS = { liquid: 0, held: 0, property: 0, undelivered: 0 };

/** What is there less what was booked, for each kind of wealth by itself, and what left one place without arriving. */
export async function gapsIn(guildId: string): Promise<typeof NO_GAPS> {
	const { money, held, property } = await booksOf(guildId);
	const there = await wealthIn(guildId);
	const paired = PAIRED_SOURCES.reduce(
		(sum, source) => sum + (money[source]?.amount ?? 0) + (held[source]?.amount ?? 0),
		0,
	);
	return {
		liquid: there.liquid - totalOf(money),
		held: there.held - totalOf(held),
		property: there.property - totalOf(property),
		undelivered: 0 - paired,
	};
}

/** Left behind by nothing: no waiting totals, batches, payments or ids on any record or on any day. */
export async function leftovers(): Promise<number> {
	const books = ["waiting", "flushing", "unwritten", "closing", "owed", "settled"];
	const having = (fields: string[]): object => ({ $or: fields.map((field) => ({ [field]: { $exists: true } })) });
	let left = await Economy.countDocuments(having([...books, "shut", "openedFor"])).exec();
	left += await Heist.countDocuments({ status: "done" }).exec();
	left += await Bounty.countDocuments({ pot: 0, raid: null, lastRaidAt: null }).exec();
	for (const { collection } of [Heist, Bounty, Lottery, MangoStashEntry, CasinoHand, CasinoRound]) {
		left += (await mongoose.connection.db?.collection(collection.name).countDocuments(having(books))) ?? 0;
	}
	const applied = { "applied.0": { $exists: true } };
	return left + (await MoneyDay.countDocuments(applied).exec()) + (await ActivityDay.countDocuments(applied).exec());
}
