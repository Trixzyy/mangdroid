import { type PipelineStage } from "mongoose";
import { ECONOMY, type EconomyCooldownKey } from "@config/constants";
import {
	Economy,
	type EconomyAccount,
	type InventoryItem,
	type LuckBoost,
	type Pet,
} from "@database/models/economy.schema";
import { type EconomyClosure, EconomyClosureEntry } from "@database/models/economyClosure.schema";
import { purgeStash } from "@database/repositories/mangoStashRepository";
import { purgeGoals } from "@database/repositories/serverGoalRepository";
import { getTuning } from "@database/repositories/tuningRepository";

const LEAN = { lean: true as const, returnDocument: "after" as const };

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
		{ guildId, userId, economyVersion: { $exists: false } },
		[
			{ $set: { upgradeRefund: { $multiply: [owedUpgrades, ECONOMY.bankUpgradeRefund] } } },
			{
				$set: {
					bank: { $add: [{ $ifNull: ["$bank", 0] }, "$upgradeRefund"] },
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

/** Opens an account on first use; one closed here before gets no second starting wallet, achievement or quest reward. */
export async function getOrCreateAccount(guildId: string, userId: string): Promise<EconomyAccount> {
	const existing = await findAccount(guildId, userId);
	if (existing !== null) return existing;

	const closure = await findClosure(guildId, userId);
	const account = (await Economy.findOneAndUpdate(
		{ guildId, userId },
		{
			$setOnInsert: {
				guildId,
				userId,
				wallet: closure === null ? (await getTuning(guildId)).startingWallet : 0,
				bank: ECONOMY.startingBank,
				economyVersion: ECONOMY_VERSION,
				convertedAt: new Date(),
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
	return (await current(account)) ?? account;
}

export async function findAccount(guildId: string, userId: string): Promise<EconomyAccount | null> {
	return current(await Economy.findOne({ guildId, userId }).lean<EconomyAccount>().exec());
}

/** When each member last ran an economy command, held so a burst of commands writes once. */
const lastMarked = new Map<string, number>();
const MARK_EVERY_MS = 10 * 60_000;

/** Notes an economy command, which keeps passive income landing for a day; an account not opened yet is left alone. */
export async function markEconomyActive(guildId: string, userId: string, now: number = Date.now()): Promise<void> {
	const key = `${guildId}:${userId}`;
	if (now - (lastMarked.get(key) ?? 0) < MARK_EVERY_MS) return;
	lastMarked.set(key, now);
	if (lastMarked.size > 10_000) lastMarked.delete(lastMarked.keys().next().value ?? key);
	await Economy.updateOne({ guildId, userId }, { $set: { lastActive: new Date(now) } }).exec();
}

export function clearActivityMarks(): void {
	lastMarked.clear();
}

/** An account to look at. `opened` is false for somebody with none here, whose every figure is then zero. */
export type AccountLook = EconomyAccount & { opened: boolean };

/** For a screen that only shows: it writes nothing, so looking never opens an account or pays the starting wallet. */
export async function lookAtAccount(guildId: string, userId: string): Promise<AccountLook> {
	const account = await findAccount(guildId, userId);
	if (account !== null) return { ...account, opened: true };

	const closure = await findClosure(guildId, userId);
	return {
		...new Economy({ guildId, userId, ...(closure ?? {}) }).toObject<EconomyAccount>(),
		opened: false,
	};
}

/** An administrator's wipe, which starts the member off afresh, so what they closed before is forgotten too. */
export async function deleteAccount(guildId: string, userId: string): Promise<boolean> {
	const result = await Economy.deleteOne({ guildId, userId }).exec();
	await EconomyClosureEntry.deleteOne({ guildId, userId }).exec();
	return result.deletedCount > 0;
}

type PaidOnce = Pick<EconomyClosure, "achievements" | "quests" | "goal" | "lastGoal">;

async function findClosure(guildId: string, userId: string): Promise<PaidOnce | null> {
	return EconomyClosureEntry.findOne({ guildId, userId })
		.select("achievements quests goal lastGoal")
		.lean<PaidOnce>()
		.exec();
}

/**
 * Closes an account its owner asked to close, only while it is as it was read, so a reward claimed meanwhile cannot be
 * forgotten. What was paid once is written down before the account goes, so a restart in between loses nothing.
 */
export async function closeAccount(account: EconomyAccount): Promise<boolean> {
	const { guildId, userId } = account;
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
	const result = await Economy.deleteOne({ guildId, userId, updatedAt: account.updatedAt }).exec();
	return result.deletedCount > 0;
}

const ADJUST_ATTEMPTS = 3;

/** Made first when missing, and made again when it was deleted between the two writes, so a payout is never lost. */
async function adjustBalance(
	field: "wallet" | "bank",
	guildId: string,
	userId: string,
	delta: number,
): Promise<EconomyAccount> {
	for (let attempt = 0; attempt < ADJUST_ATTEMPTS; attempt += 1) {
		await getOrCreateAccount(guildId, userId);
		const account = (await Economy.findOneAndUpdate(
			{ guildId, userId },
			{ $inc: { [field]: delta } },
			LEAN,
		).exec()) as EconomyAccount | null;
		if (account !== null) return account;
	}

	throw new Error(`The ${field} of ${userId} in ${guildId} could not be changed: the account kept being deleted.`);
}

export async function adjustWallet(guildId: string, userId: string, delta: number): Promise<EconomyAccount> {
	return adjustBalance("wallet", guildId, userId, delta);
}

export async function adjustBank(guildId: string, userId: string, delta: number): Promise<EconomyAccount> {
	return adjustBalance("bank", guildId, userId, delta);
}

/** A negative debit would be a credit, so one is a bug however it arrived, and nothing moves. */
function refuseNegative(amount: number): void {
	if (!Number.isFinite(amount) || amount < 0)
		throw new Error(`Refused to debit ${String(amount)}: a debit is never negative.`);
}

/** The filter requires sufficient funds, so two concurrent spends cannot both succeed. */
export async function debitWallet(guildId: string, userId: string, amount: number): Promise<EconomyAccount | null> {
	refuseNegative(amount);
	return Economy.findOneAndUpdate({ guildId, userId, wallet: { $gte: amount } }, { $inc: { wallet: -amount } }, LEAN)
		.lean<EconomyAccount>()
		.exec();
}

export async function debitBank(guildId: string, userId: string, amount: number): Promise<EconomyAccount | null> {
	refuseNegative(amount);
	return Economy.findOneAndUpdate({ guildId, userId, bank: { $gte: amount } }, { $inc: { bank: -amount } }, LEAN)
		.lean<EconomyAccount>()
		.exec();
}

/** Both halves move in one update, so nothing can fail between taking the money and putting it in the bank. */
export async function deposit(guildId: string, userId: string, amount: number): Promise<EconomyAccount | null> {
	refuseNegative(amount);
	return Economy.findOneAndUpdate(
		{ guildId, userId, wallet: { $gte: amount } },
		{ $inc: { wallet: -amount, bank: amount } },
		LEAN,
	)
		.lean<EconomyAccount>()
		.exec();
}

export async function withdraw(guildId: string, userId: string, amount: number): Promise<EconomyAccount | null> {
	refuseNegative(amount);
	return Economy.findOneAndUpdate(
		{ guildId, userId, bank: { $gte: amount } },
		{ $inc: { bank: -amount, wallet: amount } },
		LEAN,
	)
		.lean<EconomyAccount>()
		.exec();
}

/** What an account may still send on one UTC day. */
export interface DailySend {
	day: string;
	limit: number;
}

/** The day's total is checked in the update that takes the money, so two transfers at once cannot both fit under it. */
async function debitWithin(
	guildId: string,
	userId: string,
	amount: number,
	{ day, limit }: DailySend,
): Promise<EconomyAccount | null> {
	refuseNegative(amount);
	if (amount > limit) return null;

	return Economy.findOneAndUpdate(
		{
			guildId,
			userId,
			wallet: { $gte: amount },
			$or: [{ "sent.day": { $ne: day } }, { "sent.total": { $lte: limit - amount } }],
		},
		[
			{
				$set: {
					wallet: { $subtract: ["$wallet", amount] },
					sent: {
						day,
						total: { $add: [{ $cond: [{ $eq: ["$sent.day", day] }, "$sent.total", 0] }, amount] },
					},
				},
			},
		],
		{ ...LEAN, updatePipeline: true },
	)
		.lean<EconomyAccount>()
		.exec();
}

/** The credit only happens once the debit has landed; `daily` holds the sender to a day's limit. */
export async function transfer(
	guildId: string,
	fromId: string,
	toId: string,
	amount: number,
	daily?: DailySend,
): Promise<boolean> {
	const debited =
		daily === undefined
			? await debitWallet(guildId, fromId, amount)
			: await debitWithin(guildId, fromId, amount, daily);
	if (!debited) return false;

	try {
		await adjustWallet(guildId, toId, amount);
		return true;
	} catch (error) {
		// Put the money back rather than letting it vanish mid-transfer.
		await adjustWallet(guildId, fromId, amount);
		if (daily) {
			await Economy.updateOne(
				{ guildId, userId: fromId, "sent.day": daily.day },
				{ $inc: { "sent.total": -amount } },
			).exec();
		}
		throw error;
	}
}

export const COOLDOWN_FIELDS = {
	daily: "lastDaily",
	work: "lastWorked",
	rob: "lastRobbed",
	heist: "lastHeist",
	beg: "lastBegged",
	fish: "lastFished",
	hunt: "lastHunted",
	scout: "lastScouted",
} as const satisfies Record<EconomyCooldownKey, keyof EconomyAccount>;

/** Either field can be missing on a stored record, since Mongoose adds defaults only when it writes one. */
type IncomeEarner = Pick<EconomyAccount, "guildId" | "userId"> &
	Partial<Pick<EconomyAccount, "house" | "businesses" | "pet" | "incomeHour" | "lastActive">>;

/**
 * Every account with a house, a business or a pet that has not been paid for this hour, in every server, and whose
 * owner ran an economy command since `activeSince`: income waits for anybody away longer.
 */
export function incomeEarners(hour: number, activeSince: Date): AsyncIterable<IncomeEarner> {
	return Economy.find({
		$and: [
			{ $or: [{ house: { $ne: null } }, { "businesses.0": { $exists: true } }, { "pet.petId": { $type: "string" } }] },
			{ $or: [{ incomeHour: { $lt: hour } }, { incomeHour: { $exists: false } }] },
			{ lastActive: { $gt: activeSince } },
		],
	})
		.select({ guildId: 1, userId: 1, house: 1, businesses: 1, pet: 1, incomeHour: 1, lastActive: 1 })
		.lean<IncomeEarner[]>()
		.cursor();
}

/** Pays one hour once: the update matches only while the account still holds the hour it was read with. */
export async function payHourlyIncome(
	guildId: string,
	userId: string,
	paidHour: number | undefined,
	hour: number,
	amount: number,
): Promise<boolean> {
	const result = await Economy.updateOne(
		{ guildId, userId, incomeHour: paidHour ?? { $exists: false } },
		{ $inc: { bank: amount }, $set: { incomeHour: hour } },
	).exec();
	return result.modifiedCount === 1;
}

export async function setCooldown(
	guildId: string,
	userId: string,
	key: EconomyCooldownKey,
	at: Date = new Date(),
): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $set: { [COOLDOWN_FIELDS[key]]: at } }).exec();
}

/** Moves a cooldown on only from the value it was read at, so two runs racing cannot both be paid. */
export async function claimCooldown(
	guildId: string,
	userId: string,
	key: EconomyCooldownKey,
	readAt: Date | null,
	at: Date,
): Promise<boolean> {
	const field = COOLDOWN_FIELDS[key];
	const result = await Economy.updateOne({ guildId, userId, [field]: readAt }, { $set: { [field]: at } }).exec();
	return result.modifiedCount === 1;
}

/** Raises the job level to `level`, never lowering it, so two shifts finishing together cannot undo each other. */
export async function raiseJobLevel(guildId: string, userId: string, level: number): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $max: { jobLevel: level } }).exec();
}

export async function incrementCounters(
	guildId: string,
	userId: string,
	counters: Partial<Record<keyof EconomyAccount, number>>,
): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $inc: counters }).exec();
}

/** Matches only an account that can pay, for an update that takes the price as it hands over the goods. */
function paying(price: number): { wallet?: { $gte: number } } {
	refuseNegative(price);
	return price > 0 ? { wallet: { $gte: price } } : {};
}

type LeaderboardField = "wallet" | "bank" | "total";

/** `_id` last so the order is total, since equal balances are the normal case. */
export async function getLeaderboard(
	guildId: string,
	limit: number,
	field: LeaderboardField = "total",
	skip = 0,
): Promise<(EconomyAccount & { total: number })[]> {
	if (field === "total") {
		return Economy.aggregate<EconomyAccount & { total: number }>([
			{ $match: { guildId } },
			{ $addFields: { total: { $add: ["$wallet", "$bank"] } } },
			{ $sort: { total: -1, _id: 1 } },
			{ $skip: skip },
			{ $limit: limit },
		]).exec();
	}

	const accounts = await Economy.find({ guildId })
		.sort({ [field]: -1, _id: 1 })
		.skip(skip)
		.limit(limit)
		.lean<EconomyAccount[]>()
		.exec();

	return accounts.map((account) => ({ ...account, total: account.wallet + account.bank }));
}

export async function countAccounts(guildId: string): Promise<number> {
	return Economy.countDocuments({ guildId }).exec();
}

/** Where one account sits on the leaderboard, counted in the database rather than by paging through it. */
export async function getEconomyRank(
	guildId: string,
	userId: string,
	field: LeaderboardField = "total",
): Promise<number | null> {
	return (await getEconomyStanding(guildId, userId, field))?.rank ?? null;
}

/** Somebody's balances in one server and where they rank there, or null without an account. */
export async function getEconomyStanding(
	guildId: string,
	userId: string,
	field: LeaderboardField = "total",
): Promise<(MoneyStanding & { rank: number }) | null> {
	const account = await findAccount(guildId, userId);
	if (!account) return null;

	const standing = { userId, wallet: account.wallet, bank: account.bank, total: account.wallet + account.bank };
	const [result] = await Economy.aggregate<{ ahead: number }>([
		{ $match: { guildId } },
		{ $addFields: { total: { $add: ["$wallet", "$bank"] } } },
		{ $match: { [field]: { $gt: standing[field] } } },
		{ $count: "ahead" },
	]).exec();

	return { ...standing, rank: (result?.ahead ?? 0) + 1 };
}

/** One person's money across several servers, added together. */
interface MoneyStanding {
	userId: string;
	wallet: number;
	bank: number;
	total: number;
}

/** Each person's accounts in these servers folded into one row, so the bot-wide board ranks people rather than accounts. */
function combined(guildIds: readonly string[]): PipelineStage[] {
	return [
		{ $match: { guildId: { $in: [...guildIds] } } },
		{ $group: { _id: "$userId", wallet: { $sum: "$wallet" }, bank: { $sum: "$bank" } } },
		{ $addFields: { total: { $add: ["$wallet", "$bank"] } } },
	];
}

export async function getGlobalLeaderboard(
	guildIds: readonly string[],
	limit: number,
	field: LeaderboardField = "total",
	skip = 0,
): Promise<MoneyStanding[]> {
	return Economy.aggregate<MoneyStanding>([
		...combined(guildIds),
		// `_id` is the user id here, which still makes the order total between equal balances.
		{ $sort: { [field]: -1, _id: 1 } },
		{ $skip: skip },
		{ $limit: limit },
		{ $project: { _id: 0, userId: "$_id", wallet: 1, bank: 1, total: 1 } },
	]).exec();
}

export async function countGlobalAccounts(guildIds: readonly string[]): Promise<number> {
	const [result] = await Economy.aggregate<{ people: number }>([...combined(guildIds), { $count: "people" }]).exec();

	return result?.people ?? 0;
}

export async function getGlobalRank(
	guildIds: readonly string[],
	userId: string,
	field: LeaderboardField = "total",
): Promise<number | null> {
	return (await getGlobalStanding(guildIds, userId, field))?.rank ?? null;
}

/** Somebody's balances added up across `guildIds` and where that ranks, or null with no account in any of them. */
export async function getGlobalStanding(
	guildIds: readonly string[],
	userId: string,
	field: LeaderboardField = "total",
): Promise<(MoneyStanding & { rank: number }) | null> {
	const [mine] = await Economy.aggregate<{ wallet: number; bank: number; total: number }>([
		{ $match: { guildId: { $in: [...guildIds] }, userId } },
		{ $group: { _id: "$userId", wallet: { $sum: "$wallet" }, bank: { $sum: "$bank" } } },
		{ $addFields: { total: { $add: ["$wallet", "$bank"] } } },
	]).exec();
	if (mine === undefined) return null;

	const [result] = await Economy.aggregate<{ ahead: number }>([
		...combined(guildIds),
		{ $match: { [field]: { $gt: mine[field] } } },
		{ $count: "ahead" },
	]).exec();

	return { userId, wallet: mine.wallet, bank: mine.bank, total: mine.total, rank: (result?.ahead ?? 0) + 1 };
}

export async function getGuildTotals(
	guildId: string,
): Promise<{ accounts: number; wallet: number; bank: number; richest: EconomyAccount | null }> {
	const [totals] = await Economy.aggregate<{ accounts: number; wallet: number; bank: number }>([
		{ $match: { guildId } },
		{ $group: { _id: null, accounts: { $sum: 1 }, wallet: { $sum: "$wallet" }, bank: { $sum: "$bank" } } },
	]).exec();

	const [richest] = await getLeaderboard(guildId, 1);

	return {
		accounts: totals?.accounts ?? 0,
		wallet: totals?.wallet ?? 0,
		bank: totals?.bank ?? 0,
		richest: richest ?? null,
	};
}

/**
 * Adds an item, taking `price` for it in the same update. Null when the account does not exist or cannot pay, or when
 * the item is already held as many times as `maxHeld` allows.
 */
export async function addInventoryItem(
	guildId: string,
	userId: string,
	item: Omit<InventoryItem, "purchasedAt"> & { purchasedAt?: Date },
	maxHeld?: number,
	price = 0,
): Promise<EconomyAccount | null> {
	const buyer = { guildId, userId, ...paying(price) };
	if (maxHeld !== undefined && item.quantity > maxHeld) return null;
	// With a cap, the stack only grows while it stays within it, checked in the same update.
	const row =
		maxHeld === undefined
			? { itemId: item.itemId }
			: { itemId: item.itemId, quantity: { $lte: maxHeld - item.quantity } };
	const stack = (): Promise<EconomyAccount | null> =>
		Economy.findOneAndUpdate(
			{ ...buyer, inventory: { $elemMatch: row } },
			{ $inc: { "inventory.$.quantity": item.quantity, wallet: -price } },
			LEAN,
		)
			.lean<EconomyAccount>()
			.exec();

	// Pushed only while the item is still missing, so two first purchases at once cannot make two rows of it.
	const push = (): Promise<EconomyAccount | null> =>
		Economy.findOneAndUpdate(
			{ ...buyer, "inventory.itemId": { $ne: item.itemId } },
			{ $push: { inventory: { ...item, purchasedAt: item.purchasedAt ?? new Date() } }, $inc: { wallet: -price } },
			LEAN,
		)
			.lean<EconomyAccount>()
			.exec();

	// A push refused because the row now exists, or a stack that missed a row used up meanwhile, lands next round.
	for (let round = 0; round < 2; round += 1) {
		const added = (await stack()) ?? (await push());
		if (added) return added;
	}
	return null;
}

/** Conditional removal, so an item cannot be consumed twice concurrently. */
export async function removeInventoryItem(
	guildId: string,
	userId: string,
	itemId: string,
	quantity = 1,
): Promise<EconomyAccount | null> {
	const updated = await Economy.findOneAndUpdate(
		{ guildId, userId, inventory: { $elemMatch: { itemId, quantity: { $gte: quantity } } } },
		{ $inc: { "inventory.$.quantity": -quantity } },
		LEAN,
	)
		.lean<EconomyAccount>()
		.exec();

	if (!updated) return null;

	await Economy.updateOne({ guildId, userId }, { $pull: { inventory: { quantity: { $lte: 0 } } } }).exec();
	return findAccount(guildId, userId);
}

export async function setFields(
	guildId: string,
	userId: string,
	fields: Partial<EconomyAccount>,
): Promise<EconomyAccount> {
	return Economy.findOneAndUpdate(
		{ guildId, userId },
		{ $set: fields },
		{ ...LEAN, upsert: true },
	).exec() as Promise<EconomyAccount>;
}

type Slot = "house" | "pet";

const SLOT_ID = { house: "house.houseId", pet: "pet.petId" } as const satisfies Record<Slot, string>;

/** Fills an empty house or pet slot, taking its price in the same update; false when it was filled or is too dear. */
export async function fillSlot<S extends Slot>(
	guildId: string,
	userId: string,
	slot: S,
	value: NonNullable<EconomyAccount[S]>,
	price = 0,
): Promise<boolean> {
	const result = await Economy.updateOne(
		{ guildId, userId, ...paying(price), [slot]: null },
		{ $set: { [slot]: value }, $inc: { wallet: -price } },
	).exec();
	return result.modifiedCount === 1;
}

/** Empties the slot and pays `refund` in one update, only while it still holds `id`, so a second press pays nothing. */
export async function emptySlot(guildId: string, userId: string, slot: Slot, id: string, refund = 0): Promise<boolean> {
	const result = await Economy.updateOne(
		{ guildId, userId, [SLOT_ID[slot]]: id },
		{ $set: { [slot]: null }, $inc: { wallet: refund } },
	).exec();
	return result.modifiedCount === 1;
}

/** Changes the pet's own fields only while it is still the same pet, so a feed cannot bring back a rehomed one. */
export async function updatePet(
	guildId: string,
	userId: string,
	petId: string,
	fields: Partial<Omit<Pet, "petId">>,
): Promise<boolean> {
	const changes = Object.fromEntries(Object.entries(fields).map(([field, value]) => [`pet.${field}`, value]));
	const result = await Economy.updateOne({ guildId, userId, [SLOT_ID.pet]: petId }, { $set: changes }).exec();
	return result.matchedCount === 1;
}

/** Adds a business unless it is already owned, taking its price in the same update; false when owned or too dear. */
export async function addBusiness(
	guildId: string,
	userId: string,
	business: EconomyAccount["businesses"][number],
	price = 0,
): Promise<boolean> {
	const result = await Economy.updateOne(
		{ guildId, userId, ...paying(price), "businesses.businessId": { $ne: business.businessId } },
		{ $push: { businesses: business }, $inc: { wallet: -price } },
	).exec();
	return result.modifiedCount === 1;
}

/** Takes a business off its owner and pays `refund` in one update, so two Sell presses cannot both be paid. */
export async function removeBusiness(
	guildId: string,
	userId: string,
	businessId: string,
	refund = 0,
): Promise<boolean> {
	const result = await Economy.updateOne(
		{ guildId, userId, "businesses.businessId": businessId },
		{ $pull: { businesses: { businessId } }, $inc: { wallet: refund } },
	).exec();
	return result.modifiedCount === 1;
}

/** Moves `lastDaily` on only from the value it was read at, so two claims racing cannot both be paid. */
export async function claimDailySlot(
	guildId: string,
	userId: string,
	readAt: Date | null,
	at: Date,
	streak: number,
): Promise<boolean> {
	const result = await Economy.updateOne(
		{ guildId, userId, lastDaily: readAt },
		{ $set: { lastDaily: at, dailyStreak: streak } },
	).exec();
	return result.modifiedCount === 1;
}

export async function resetGuild(guildId: string): Promise<number> {
	const result = await Economy.deleteMany({ guildId }).exec();
	await EconomyClosureEntry.deleteMany({ guildId }).exec();
	await purgeStash(guildId);
	await purgeGoals(guildId);
	return result.deletedCount;
}

export type ToolWear = "used" | "broke" | "none";

/** Takes one use off the tool in hand, each step conditional, so two casts at once can never use more than there is. */
export async function wearTool(guildId: string, userId: string, itemId: string, fullUses: number): Promise<ToolWear> {
	// A step that lost a race to another use reads the tool afresh, at most a few times.
	for (let pass = 0; pass < 4; pass += 1) {
		const wear = await wearOnce(guildId, userId, itemId, fullUses);
		if (wear !== "none") return wear;
		const still = await Economy.exists({
			guildId,
			userId,
			inventory: { $elemMatch: { itemId, quantity: { $gte: 1 } } },
		});
		if (!still) return "none";
	}
	return "none";
}

async function wearOnce(guildId: string, userId: string, itemId: string, fullUses: number): Promise<ToolWear> {
	const held = { itemId, quantity: { $gte: 1 } };

	const worn = await Economy.updateOne(
		{ guildId, userId, inventory: { $elemMatch: { ...held, uses: { $gt: 1 } } } },
		{ $inc: { "inventory.$.uses": -1 } },
	).exec();
	if (worn.modifiedCount === 1) return "used";

	if (fullUses > 1) {
		const fresh = await Economy.updateOne(
			{ guildId, userId, inventory: { $elemMatch: { ...held, uses: { $in: [null, 0] } } } },
			{ $set: { "inventory.$.uses": fullUses - 1 } },
		).exec();
		if (fresh.modifiedCount === 1) return "used";
	}

	const last = await Economy.updateOne(
		{ guildId, userId, inventory: { $elemMatch: { ...held, uses: { $in: fullUses > 1 ? [1] : [1, null, 0] } } } },
		{ $inc: { "inventory.$.quantity": -1 }, $unset: { "inventory.$.uses": "" } },
	).exec();
	if (last.modifiedCount !== 1) return "none";

	await Economy.updateOne({ guildId, userId }, { $pull: { inventory: { quantity: { $lte: 0 } } } }).exec();
	return "broke";
}

/** Puts one catch in the bag; false when the bag already holds `maxStacks` other kinds. */
export async function addToBag(guildId: string, userId: string, itemId: string, maxStacks: number): Promise<boolean> {
	const stack = async (): Promise<boolean> =>
		(await Economy.updateOne({ guildId, userId, "bag.itemId": itemId }, { $inc: { "bag.$.quantity": 1 } }).exec())
			.modifiedCount === 1;

	if (await stack()) return true;

	const pushed = await Economy.updateOne(
		{
			guildId,
			userId,
			"bag.itemId": { $ne: itemId },
			$expr: { $lt: [{ $size: { $ifNull: ["$bag", []] } }, maxStacks] },
		},
		{ $push: { bag: { itemId, quantity: 1 } } },
	).exec();
	if (pushed.modifiedCount === 1) return true;

	// Another catch of the same kind may have made the stack in between.
	return stack();
}

/** Takes a whole stack out of the bag and answers how many there were, so a stack can only be sold once. */
export async function takeStack(guildId: string, userId: string, itemId: string): Promise<number> {
	const before = await Economy.findOneAndUpdate(
		{ guildId, userId, "bag.itemId": itemId },
		{ $pull: { bag: { itemId } } },
		{ projection: { bag: 1 } },
	)
		.lean<Pick<EconomyAccount, "bag">>()
		.exec();

	return (before?.bag ?? [])
		.filter((stack) => stack.itemId === itemId)
		.reduce((sum, stack) => sum + Math.max(0, stack.quantity), 0);
}

/** Uses one bait if there is any. */
export async function takeBait(guildId: string, userId: string): Promise<boolean> {
	const result = await Economy.updateOne({ guildId, userId, bait: { $gte: 1 } }, { $inc: { bait: -1 } }).exec();
	return result.modifiedCount === 1;
}

export async function addBait(guildId: string, userId: string, amount: number): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $inc: { bait: amount } }).exec();
}

/** Marks a scouting trip as offered with its places, at the moment its cooldown was claimed. */
export async function offerScout(guildId: string, userId: string, at: Date, placeIds: string[]): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $set: { scoutOffered: at, scoutPlaces: placeIds } }).exec();
}

/** Claims the trip offered at `at`, to a place it offered; only the first press on it gets true. */
export async function claimScout(guildId: string, userId: string, at: Date, placeId: string): Promise<boolean> {
	const result = await Economy.updateOne(
		{ guildId, userId, scoutOffered: at, scoutPlaces: placeId },
		{ $set: { scoutOffered: null, scoutPlaces: [] } },
	).exec();
	return result.modifiedCount === 1;
}

/** Takes `share` of the wallet, at most `cap`, worked out in the update that takes it; answers how much that was. */
export async function takeWalletShare(guildId: string, userId: string, share: number, cap: number): Promise<number> {
	const taken = { $min: [{ $floor: { $multiply: ["$wallet", share] } }, cap] };
	const before = await Economy.findOneAndUpdate(
		{ guildId, userId, wallet: { $gt: 0 } },
		[{ $set: { wallet: { $subtract: ["$wallet", taken] } } }],
		{ returnDocument: "before", updatePipeline: true, projection: { wallet: 1 } },
	)
		.lean<Pick<EconomyAccount, "wallet">>()
		.exec();
	return before === null ? 0 : Math.min(Math.floor(before.wallet * share), cap);
}

/** Takes some of one kind of catch out of the bag; false when it no longer holds that many. */
export async function takeCatches(guildId: string, userId: string, itemId: string, quantity: number): Promise<boolean> {
	const result = await Economy.updateOne(
		{ guildId, userId, bag: { $elemMatch: { itemId, quantity: { $gte: quantity } } } },
		{ $inc: { "bag.$.quantity": -quantity } },
	).exec();
	if (result.modifiedCount !== 1) return false;
	await Economy.updateOne({ guildId, userId }, { $pull: { bag: { quantity: { $lte: 0 } } } }).exec();
	return true;
}

/** Writes catches in the collection log and answers the log as it was before them. */
export async function logCatch(
	guildId: string,
	userId: string,
	itemId: string,
	count: number,
	size: number,
): Promise<EconomyAccount["catchLog"]> {
	const before = await Economy.findOneAndUpdate(
		{ guildId, userId },
		{ $inc: { [`catchLog.${itemId}.count`]: count }, $max: { [`catchLog.${itemId}.best`]: size } },
		{ returnDocument: "before", projection: { catchLog: 1 } },
	)
		.lean<Pick<EconomyAccount, "catchLog">>()
		.exec();
	return before?.catchLog;
}

/**
 * Uses up one luck item and starts what it does, in one update. More of the same adds to the uses left, up to
 * `maxUses`; false when none is held or another drink is still working.
 */
export async function drinkLuck(
	guildId: string,
	userId: string,
	item: { itemId: string; luck: number; uses: number },
	maxUses: number,
): Promise<boolean> {
	const held = { guildId, userId, inventory: { $elemMatch: { itemId: item.itemId, quantity: { $gte: 1 } } } };
	const fresh = await Economy.updateOne(
		{ ...held, $or: [{ luckBoost: null }, { "luckBoost.left": { $lte: 0 } }] },
		{
			$inc: { "inventory.$.quantity": -1 },
			$set: { luckBoost: { itemId: item.itemId, luck: item.luck, left: item.uses } },
		},
	).exec();
	const drunk =
		fresh.modifiedCount === 1 ||
		(
			await Economy.updateOne(
				{ ...held, "luckBoost.itemId": item.itemId, "luckBoost.left": { $gt: 0, $lte: maxUses - item.uses } },
				{ $inc: { "inventory.$.quantity": -1, "luckBoost.left": item.uses } },
			).exec()
		).modifiedCount === 1;
	if (drunk) await Economy.updateOne({ guildId, userId }, { $pull: { inventory: { quantity: { $lte: 0 } } } }).exec();
	return drunk;
}

/** Uses one cast's worth of a drink, answering it as it stands after, or null when none is working. */
export async function useLuck(guildId: string, userId: string): Promise<LuckBoost | null> {
	const after = await Economy.findOneAndUpdate(
		{ guildId, userId, "luckBoost.left": { $gte: 1 } },
		{ $inc: { "luckBoost.left": -1 } },
		{ ...LEAN, projection: { luckBoost: 1 } },
	)
		.lean<Pick<EconomyAccount, "luckBoost">>()
		.exec();
	return after?.luckBoost ?? null;
}

/**
 * Counts a task towards today's quests and the lifetime count achievements read, starting the day's quests first
 * when they are from another day; answers the record as it stands after, or null for no account.
 */
export async function recordDeed(
	guildId: string,
	userId: string,
	deed: string,
	amount: number,
	day: string,
	pick: (account: EconomyAccount) => string[],
): Promise<EconomyAccount | null> {
	const count = (): Promise<EconomyAccount | null> =>
		Economy.findOneAndUpdate(
			{ guildId, userId, "quests.day": day },
			{ $inc: { [`deeds.${deed}`]: amount, [`quests.progress.${deed}`]: amount } },
			LEAN,
		)
			.lean<EconomyAccount>()
			.exec();

	const counted = await count();
	if (counted !== null) return counted;
	const account = await findAccount(guildId, userId);
	if (account === null) return null;
	await startQuestDay(guildId, userId, day, pick(account));
	return count();
}

/** Picks a new day's quests, only while the stored ones are from another day, so two first tasks start it once. */
export async function startQuestDay(guildId: string, userId: string, day: string, ids: string[]): Promise<void> {
	await Economy.updateOne(
		{ guildId, userId, "quests.day": { $ne: day } },
		{ $set: { quests: { day, ids, progress: {}, claimed: [], bonus: false } } },
	).exec();
}

/** Pays a finished quest once: it must be today's, unclaimed, and its task count must have reached the target. */
export async function claimQuestReward(
	guildId: string,
	userId: string,
	quest: { day: string; id: string; deed: string; target: number; reward: number },
): Promise<boolean> {
	const result = await Economy.updateOne(
		{
			guildId,
			userId,
			"quests.day": quest.day,
			"quests.ids": quest.id,
			"quests.claimed": { $ne: quest.id },
			[`quests.progress.${quest.deed}`]: { $gte: quest.target },
		},
		{ $push: { "quests.claimed": quest.id }, $inc: { wallet: quest.reward, "deeds.quest": 1 } },
	).exec();
	return result.modifiedCount === 1;
}

/** Pays the bonus for claiming all of a day's quests, once. */
export async function claimQuestBonus(
	guildId: string,
	userId: string,
	day: string,
	size: number,
	bonus: number,
): Promise<boolean> {
	const result = await Economy.updateOne(
		{ guildId, userId, "quests.day": day, "quests.claimed": { $size: size }, "quests.bonus": { $ne: true } },
		{ $set: { "quests.bonus": true }, $inc: { wallet: bonus } },
	).exec();
	return result.modifiedCount === 1;
}

/** Counts one trip towards somebody's part in the week's goal, putting the week before aside when a new one begins. */
export async function countOwnTrip(guildId: string, userId: string, week: string): Promise<void> {
	const count = async (): Promise<boolean> =>
		(await Economy.updateOne({ guildId, userId, "goal.week": week }, { $inc: { "goal.trips": 1 } }).exec())
			.matchedCount === 1;
	if (await count()) return;

	const begun = await Economy.updateOne(
		{ guildId, userId, "goal.week": { $ne: week } },
		[{ $set: { lastGoal: { $ifNull: ["$goal", null] }, goal: { $literal: { week, trips: 1, paid: false } } } }],
		{ updatePipeline: true },
	).exec();
	// Another trip began the week in between, so this one is counted onto it.
	if (begun.matchedCount === 0) await count();
}

/** Pays a share of a reached goal and hands over its title in one update, so it can never be paid twice. */
export async function claimGoalShare(
	guildId: string,
	userId: string,
	week: string,
	minTrips: number,
	reward: number,
	titleId: string,
): Promise<boolean> {
	for (const field of ["goal", "lastGoal"] as const) {
		const result = await Economy.updateOne(
			{
				guildId,
				userId,
				[`${field}.week`]: week,
				[`${field}.trips`]: { $gte: minTrips },
				[`${field}.paid`]: { $ne: true },
			},
			{ $set: { [`${field}.paid`]: true }, $inc: { wallet: reward }, $addToSet: { cosmetics: titleId } },
		).exec();
		if (result.modifiedCount === 1) return true;
	}
	return false;
}

/** Sells a title or style and puts it on, taking its price in the same update; false when owned or too dear. */
export async function buyCosmetic(
	guildId: string,
	userId: string,
	cosmetic: { id: string; slot: "title" | "style" },
	price: number,
): Promise<boolean> {
	const result = await Economy.updateOne(
		{ guildId, userId, ...paying(price), cosmetics: { $ne: cosmetic.id } },
		{ $push: { cosmetics: cosmetic.id }, $set: { [cosmetic.slot]: cosmetic.id }, $inc: { wallet: -price } },
	).exec();
	return result.modifiedCount === 1;
}

/** Puts a title or style on, or takes it off with null; the caller has checked that it is theirs. */
export async function wearCosmetic(
	guildId: string,
	userId: string,
	slot: "title" | "style",
	id: string | null,
): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $set: { [slot]: id } }).exec();
}

export async function grantCosmetic(guildId: string, userId: string, id: string): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $addToSet: { cosmetics: id } }).exec();
}

/** Records an achievement and pays it in one update, so it can never be paid twice. */
export async function grantAchievement(
	guildId: string,
	userId: string,
	id: string,
	reward: number,
	at: Date,
): Promise<boolean> {
	const result = await Economy.updateOne(
		{ guildId, userId, "achievements.id": { $ne: id } },
		{ $push: { achievements: { id, at } }, $inc: { wallet: reward } },
	).exec();
	return result.modifiedCount === 1;
}

/**
 * Trades money and properties for the next prestige, only while the record is still at `level` and worth `cost`, so a
 * second press, or money spent meanwhile, changes nothing.
 */
export async function prestigeAccount(
	guildId: string,
	userId: string,
	level: number,
	cost: number,
	startingWallet: number,
): Promise<boolean> {
	const worth = {
		$add: [{ $ifNull: ["$wallet", 0] }, { $ifNull: ["$bank", 0] }, { $ifNull: ["$house.value", 0] }],
	};
	const result = await Economy.updateOne(
		{
			guildId,
			userId,
			...(level === 0 ? { prestige: { $in: [0, null] } } : { prestige: level }),
			$expr: { $gte: [worth, cost] },
		},
		{
			$set: {
				prestige: level + 1,
				wallet: startingWallet,
				bank: ECONOMY.startingBank,
				house: null,
				businesses: [],
			},
		},
	).exec();
	return result.modifiedCount === 1;
}
