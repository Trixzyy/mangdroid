import { type PipelineStage } from "mongoose";
import { CONTRACT, ECONOMY, type EconomyCooldownKey } from "@config/constants";
import { type Activity, activityOf, type MoneyOut, type PropertySource } from "@config/moneySources";
import {
	booked,
	bookedAs,
	bookedStage,
	countedActivity,
	DURABLE,
	forStash,
	heldAs,
	type MoneyParts,
	OPEN,
	type Purse,
	stagedAs,
} from "@database/economyBook.util";
import {
	type Business,
	Economy,
	type EconomyAccount,
	type Revenge,
	type House,
	type InventoryItem,
	type JobTask,
	type LuckBoost,
	type Pet,
	type PetTrip,
} from "@database/models/economy.schema";
import { EconomyClosureEntry } from "@database/models/economyClosure.schema";
import { businessWorth, LIQUID, PROPERTY } from "@database/moneyHeld.util";
import { accountHolder, hasRoom } from "@database/repositories/economyDayRepository";
import { openingTitlesFor } from "@database/repositories/economyOpeningRepository";
import { purgeStash } from "@database/repositories/mangoStashRepository";
import {
	type DailySend,
	deleteAccounts,
	findAccount,
	findClosure,
	orRefusal,
	payOut,
	refuseNegative,
	sendMoney,
} from "@database/repositories/moneyRepository";
import { purgeGoals } from "@database/repositories/serverGoalRepository";
import { purgeContracts } from "@database/repositories/townContractRepository";

export {
	adjustBank,
	adjustWallet,
	closeAccount,
	type DailySend,
	debitBank,
	debitWallet,
	deleteAccount,
	ECONOMY_VERSION,
	findAccount,
	getOrCreateAccount,
	placeMoney,
	payWallet,
	sendMoney,
} from "@database/repositories/moneyRepository";

const LEAN = { lean: true as const, returnDocument: "after" as const };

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
export type AccountLook = EconomyAccount & {
	opened: boolean;
	/** The titles opening one now would give, in the week after a reset and to whoever was here before it. */
	openingTitles?: string[];
};

/** For a screen that only shows: it writes nothing, so looking never opens an account or pays the starting wallet. */
export async function lookAtAccount(guildId: string, userId: string): Promise<AccountLook> {
	const account = await findAccount(guildId, userId);
	if (account !== null) return { ...account, opened: true };

	const [closure, openingTitles] = await Promise.all([findClosure(guildId, userId), openingTitlesFor(guildId, userId)]);
	return {
		...new Economy({ guildId, userId, ...(closure ?? {}) }).toObject<EconomyAccount>(),
		opened: false,
		openingTitles,
	};
}

/** Both halves move in one update, so nothing can fail between taking the money and putting it in the bank. */
export async function deposit(guildId: string, userId: string, amount: number): Promise<EconomyAccount | null> {
	refuseNegative(amount);
	const moved = await Economy.findOneAndUpdate(
		{ guildId, userId, ...OPEN, wallet: { $gte: amount } },
		{ $inc: { wallet: -amount, bank: amount } },
		LEAN,
	)
		.lean<EconomyAccount>()
		.exec();
	return orRefusal(guildId, moved);
}

export async function withdraw(guildId: string, userId: string, amount: number): Promise<EconomyAccount | null> {
	refuseNegative(amount);
	const moved = await Economy.findOneAndUpdate(
		{ guildId, userId, ...OPEN, bank: { $gte: amount } },
		{ $inc: { bank: -amount, wallet: amount } },
		LEAN,
	)
		.lean<EconomyAccount>()
		.exec();
	return orRefusal(guildId, moved);
}

/** One member paying another; `daily` holds the sender to a day's limit. */
export async function transfer(
	guildId: string,
	fromId: string,
	toId: string,
	amount: number,
	daily?: DailySend,
): Promise<boolean> {
	const sent = await sendMoney({
		guildId,
		fromId,
		toId,
		amount,
		out: "transfer-sent",
		into: "transfer-received",
		...(daily === undefined ? {} : { daily }),
	});
	return sent !== null;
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
	Partial<Pick<EconomyAccount, "house" | "businesses" | "pet" | "prestige" | "incomeHour" | "lastActive">>;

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
		.select({ guildId: 1, userId: 1, house: 1, businesses: 1, pet: 1, prestige: 1, incomeHour: 1, lastActive: 1 })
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
	return movedWith(
		{ guildId, userId },
		{ incomeHour: paidHour ?? { $exists: false } },
		{ "hourly-income": amount },
		{ $set: { incomeHour: hour } },
		{ purse: "bank" },
	);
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

/** Starts a shift before its time, once: the break, the wait and the Coffee Shop all have to be as they were read. */
export async function claimEarlyShift(
	guildId: string,
	userId: string,
	read: { lastWorked: Date | null; earlyShift: Date | null; facility: number },
	at: Date,
): Promise<boolean> {
	const result = await Economy.updateOne(
		{
			guildId,
			userId,
			lastWorked: read.lastWorked,
			earlyShift: read.earlyShift,
			businesses: { $elemMatch: { businessId: "coffee_shop", facility: read.facility } },
		},
		{ $set: { lastWorked: at, earlyShift: at } },
	).exec();
	return result.modifiedCount === 1;
}

/** Opens a try at getting stolen money back. */
export async function offerRevenge(guildId: string, userId: string, revenge: Revenge): Promise<void> {
	await Economy.updateOne(
		{ guildId, userId },
		{ $push: { revenges: { $each: [revenge], $slice: -ECONOMY.revengesKept } } },
	).exec();
}

/** Uses that try up; true only for the call that did it, and never once its time has passed. */
export async function claimRevenge(guildId: string, userId: string, id: string, now: Date): Promise<boolean> {
	const result = await Economy.updateOne(
		{ guildId, userId, revenges: { $elemMatch: { id, until: { $gt: now } } } },
		{ $pull: { revenges: { id } } },
	).exec();
	return result.modifiedCount === 1;
}

/** Raises the job level to `level`, never lowering it, so two shifts finishing together cannot undo each other. */
export async function raiseJobLevel(guildId: string, userId: string, level: number): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $max: { jobLevel: level } }).exec();
}

/** Never a balance: money only moves through the functions that say where it came from. */
type Counter =
	"worked" | "hoursWorked" | "begged" | "robberySuccess" | "robberyFailed" | "heistSuccess" | "heistFailed";

export async function incrementCounters(
	guildId: string,
	userId: string,
	counters: Partial<Record<Counter, number>>,
): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $inc: counters }).exec();
}

/** Matches only an open account that can pay, for an update that takes the price as it hands over the goods. */
function paying(price: number): { shut: null; wallet?: { $gte: number } } {
	refuseNegative(price);
	return price > 0 ? { ...OPEN, wallet: { $gte: price } } : OPEN;
}

/** Runs an update that moves money with something else, and answers whether it did. */
async function movedWith(
	account: { guildId: string; userId: string },
	where: object,
	parts: MoneyParts,
	change: { $set?: object; $inc?: object; [operator: string]: object | undefined },
	{ purse = "wallet", property = {} }: { purse?: Purse; property?: Partial<Record<PropertySource, number>> } = {},
): Promise<boolean> {
	const book = booked(purse, parts);
	const worth = bookedAs("property", property);
	const result = await Economy.updateOne(
		{ ...account, ...OPEN, ...where },
		{
			...change,
			$inc: { ...book.$inc, ...worth.$inc, ...change.$inc },
			$set: { ...book.$set, ...worth.$set, ...change.$set },
		},
	).exec();
	return (await orRefusal(account.guildId, result.modifiedCount === 1 ? true : null)) ?? false;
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

/** What each open server's wallets and banks add up to, for every server with at least `least` accounts. */
export async function liquidByServer(
	lockedIds: readonly string[],
	least: number,
): Promise<{ guildId: string; liquid: number }[]> {
	const totals = await Economy.aggregate<{ _id: string; liquid: number }>([
		{ $match: { guildId: { $nin: [...lockedIds] } } },
		{ $group: { _id: "$guildId", liquid: { $sum: LIQUID }, accounts: { $sum: 1 } } },
		{ $match: { accounts: { $gte: least } } },
	]).exec();
	return totals.map(({ _id, liquid }) => ({ guildId: _id, liquid }));
}

export type LiveAccount = Pick<EconomyAccount, "userId" | "wallet" | "bank" | "job"> &
	Partial<
		Pick<
			EconomyAccount,
			| "house"
			| "businesses"
			| "pet"
			| "worked"
			| "robberySuccess"
			| "robberyFailed"
			| "heistSuccess"
			| "heistFailed"
			| "catchLog"
			| "deeds"
			| "lastActive"
		> & { achievements: unknown[] }
	>;

/** Every account in a server, with only what the live economy page adds up. */
export async function accountsForLive(guildId: string): Promise<LiveAccount[]> {
	return Economy.find({ guildId })
		.select(
			"-_id userId wallet bank job house businesses pet.petId worked robberySuccess robberyFailed heistSuccess heistFailed catchLog deeds achievements.id lastActive",
		)
		.lean<LiveAccount[]>()
		.exec();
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

/** A prize arrives only on an account that has not had it, and leaves its receipt in the same update. */
const unreceived = (receipt: string | undefined): object =>
	receipt === undefined ? {} : { received: { $ne: receipt } };

/**
 * Adds an item, taking `price` for it in the same update. Null when the account does not exist or cannot pay, or when
 * the item is already held as many times as `maxHeld` allows. `receipt` is the giveaway it was won in, if it was.
 */
export async function addInventoryItem(
	guildId: string,
	userId: string,
	item: Omit<InventoryItem, "purchasedAt"> & { purchasedAt?: Date },
	maxHeld?: number,
	price = 0,
	receipt?: string,
): Promise<EconomyAccount | null> {
	const buyer = { guildId, userId, ...paying(price), ...unreceived(receipt) };
	const book = booked("wallet", { item: -price });
	if (maxHeld !== undefined && item.quantity > maxHeld) return null;
	// With a cap, the stack only grows while it stays within it, checked in the same update.
	const row =
		maxHeld === undefined
			? { itemId: item.itemId }
			: { itemId: item.itemId, quantity: { $lte: maxHeld - item.quantity } };
	const stack = (): Promise<EconomyAccount | null> =>
		Economy.findOneAndUpdate(
			{ ...buyer, inventory: { $elemMatch: row } },
			{
				$inc: { "inventory.$.quantity": item.quantity, ...book.$inc },
				$set: book.$set,
				...(receipt === undefined ? {} : { $push: { received: receipt } }),
			},
			LEAN,
		)
			.lean<EconomyAccount>()
			.exec();

	// Pushed only while the item is still missing, so two first purchases at once cannot make two rows of it.
	const push = (): Promise<EconomyAccount | null> =>
		Economy.findOneAndUpdate(
			{ ...buyer, "inventory.itemId": { $ne: item.itemId } },
			{
				$push: {
					inventory: { ...item, purchasedAt: item.purchasedAt ?? new Date() },
					...(receipt === undefined ? {} : { received: receipt }),
				},
				...book,
			},
			LEAN,
		)
			.lean<EconomyAccount>()
			.exec();

	// A push refused because the row now exists, or a stack that missed a row used up meanwhile, lands next round.
	for (let round = 0; round < 2; round += 1) {
		const added = (await stack()) ?? (await push());
		if (added) return added;
	}
	return orRefusal(guildId, null);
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

/** Takes a job, unless one was taken after `notSince`; the time is claimed in the same update. */
export async function takeJob(
	guildId: string,
	userId: string,
	job: string,
	{ at, notSince }: { at: Date; notSince: Date },
): Promise<boolean> {
	const result = await Economy.updateOne(
		{ guildId, userId, jobChangedAt: { $not: { $gt: notSince } } },
		{ $set: { job, jobChangedAt: at } },
	).exec();
	return result.matchedCount === 1;
}

export async function leaveJob(guildId: string, userId: string, without: string): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $set: { job: without } }).exec();
}

/** Counts a shift, and one more in the profession it was worked in. */
export async function countShift(guildId: string, userId: string, jobId: string | undefined): Promise<void> {
	await Economy.updateOne(
		{ guildId, userId },
		{ $inc: { worked: 1, hoursWorked: 1, ...(jobId === undefined ? {} : { [`careers.${jobId}`]: 1 }) } },
	).exec();
}

/** Gives a Mechanic a repair kit, unless they already hold as many as they can. */
export async function giveKit(guildId: string, userId: string, held: number): Promise<boolean> {
	const result = await Economy.updateOne(
		{ guildId, userId, ...OPEN, kits: { $not: { $gte: held } } },
		{ $inc: { kits: 1 } },
	).exec();
	return result.modifiedCount === 1;
}

export async function takeKit(guildId: string, userId: string): Promise<boolean> {
	const result = await Economy.updateOne({ guildId, userId, ...OPEN, kits: { $gt: 0 } }, { $inc: { kits: -1 } }).exec();
	return result.modifiedCount === 1;
}

/** Puts back a kit whose repair was refused; whoever earned another meanwhile keeps both. */
export async function returnKit(guildId: string, userId: string): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $inc: { kits: 1 } }).exec();
}

/** Repairs the tool in somebody's hand: once a day for all their tools, never past full, and only so often in its life. */
export async function repairTool(
	guildId: string,
	userId: string,
	tool: { itemId: string; full: number; gives: number; most: number },
	day: string,
): Promise<boolean> {
	const result = await Economy.updateOne(
		{
			guildId,
			userId,
			...OPEN,
			repairedOn: { $ne: day },
			inventory: {
				$elemMatch: {
					itemId: tool.itemId,
					quantity: { $gte: 1 },
					uses: { $gt: 0, $lte: tool.full - tool.gives },
					repairs: { $not: { $gte: tool.most } },
				},
			},
		},
		{ $inc: { "inventory.$.uses": tool.gives, "inventory.$.repairs": 1 }, $set: { repairedOn: day } },
	).exec();
	return result.modifiedCount === 1;
}

export async function saveTask(guildId: string, userId: string, task: JobTask): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $set: { task } }).exec();
}

/** Clears a task and pays what came of it in one update, so only the first press gets anything. */
export async function settleTask(
	guildId: string,
	userId: string,
	taskId: string,
	now: Date,
	{ mesos, bait }: { mesos: number; bait: number },
): Promise<boolean> {
	return movedWith(
		{ guildId, userId },
		{ "task.id": taskId, "task.until": { $gt: now } },
		{ "shift-extra": mesos },
		{ $set: { task: null }, $inc: { bait } },
	);
}

type Slot = "house" | "pet";

const SLOT_SOURCE = { house: "house-bought", pet: "pet-bought" } as const satisfies Record<Slot, MoneyOut>;

/** Fills an empty house or pet slot, taking its price in the same update; false when it was filled or is too dear. */
export async function fillSlot<S extends Slot>(
	guildId: string,
	userId: string,
	slot: S,
	value: NonNullable<EconomyAccount[S]>,
	price = 0,
): Promise<boolean> {
	const parts = { [SLOT_SOURCE[slot]]: -price };
	const property = slot === "house" ? { "house-bought": (value as House).value } : {};
	return movedWith(
		{ guildId, userId },
		{ ...paying(price), [slot]: null },
		parts,
		{ $set: { [slot]: value } },
		{ property },
	);
}

/** Rehomes a pet and pays `refund` in one update, only while it is still that one, so a second press pays nothing. */
export async function giveUpPet(guildId: string, userId: string, petId: string, refund = 0): Promise<boolean> {
	return movedWith({ guildId, userId }, { "pet.petId": petId }, { "pet-rehomed": refund }, { $set: { pet: null } });
}

/** The same for a house, which leaves the property total by all it counted for, however little is paid back. */
export async function sellHouse(
	guildId: string,
	userId: string,
	{ houseId, value }: Pick<House, "houseId" | "value">,
	refund = 0,
): Promise<boolean> {
	return movedWith(
		{ guildId, userId },
		{ "house.houseId": houseId, "house.value": value },
		{ "house-sold": refund },
		{ $set: { house: null } },
		{ property: { "house-sold": -value } },
	);
}

/** Changes the pet's own fields only while it is still the same pet, so a feed cannot bring back a rehomed one. */
export async function updatePet(
	guildId: string,
	userId: string,
	petId: string,
	fields: Partial<Omit<Pet, "petId">>,
): Promise<boolean> {
	const changes = Object.fromEntries(Object.entries(fields).map(([field, value]) => [`pet.${field}`, value]));
	const result = await Economy.updateOne({ guildId, userId, "pet.petId": petId }, { $set: changes }).exec();
	return result.matchedCount === 1;
}

/** Sends the pet out unless it is still out, unseen since it came back, or left after `dayStart`; one press wins. */
export async function sendPetOut(
	guildId: string,
	userId: string,
	petId: string,
	trip: Pick<PetTrip, "leftAt" | "place" | "strength">,
	dayStart: Date,
): Promise<boolean> {
	const result = await Economy.updateOne(
		{
			guildId,
			userId,
			"pet.petId": petId,
			$or: [{ "pet.trip": null }, { "pet.trip.welcomed": true, "pet.trip.leftAt": { $lt: dayStart } }],
		},
		{ $set: { "pet.trip": { ...trip, welcomed: false } } },
	).exec();
	return result.modifiedCount === 1;
}

/** Sees the pet home from that trip, once, with its mesos, its bait and a walk's cheer when it left well kept. */
export async function welcomePetHome(
	guildId: string,
	userId: string,
	petId: string,
	leftAt: Date,
	{ mesos, bait, walkedAt }: { mesos: number; bait: number; walkedAt?: Date },
): Promise<boolean> {
	return movedWith(
		{ guildId, userId },
		{ "pet.petId": petId, "pet.trip.leftAt": leftAt, "pet.trip.welcomed": false },
		{ "pet-trip": mesos },
		{
			$set: {
				"pet.trip.welcomed": true,
				...(walkedAt === undefined ? {} : { "pet.happiness": 100, "pet.lastWalked": walkedAt }),
			},
			$inc: { bait },
		},
	);
}

/** Adds a business unless it is already owned, taking its price in the same update; false when owned or too dear. */
export async function addBusiness(
	guildId: string,
	userId: string,
	business: EconomyAccount["businesses"][number],
	price = 0,
): Promise<boolean> {
	return movedWith(
		{ guildId, userId },
		{ ...paying(price), "businesses.businessId": { $ne: business.businessId } },
		{ "business-bought": -price },
		{ $push: { businesses: { ...business, value: price } } },
		{ property: { "business-bought": price } },
	);
}

/** Improves a business from `level` to the next and pays for it, so a second press finds the level already moved on. */
export async function improveBusiness(
	guildId: string,
	userId: string,
	businessId: string,
	level: number,
	price: number,
): Promise<boolean> {
	return movedWith(
		{ guildId, userId },
		{
			...paying(price),
			businesses: { $elemMatch: { businessId, facility: level === 0 ? { $in: [0, null] } : level } },
		},
		{ facility: -price },
		{ $set: { "businesses.$.facility": level + 1 } },
	);
}

/** Takes a business off its owner and pays `refund` in one update, so two Sell presses cannot both be paid. */
export async function removeBusiness(
	guildId: string,
	userId: string,
	owned: Pick<Business, "businessId" | "value" | "facility">,
	refund = 0,
): Promise<boolean> {
	return movedWith(
		{ guildId, userId },
		{
			businesses: {
				$elemMatch: { businessId: owned.businessId, value: owned.value ?? null, facility: owned.facility ?? null },
			},
		},
		{ "business-sold": refund },
		{ $pull: { businesses: { businessId: owned.businessId } } },
		{ property: { "business-sold": -businessWorth(owned) } },
	);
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
	const removed = await deleteAccounts(guildId);
	await EconomyClosureEntry.deleteMany({ guildId }).exec();
	await purgeStash(guildId);
	await purgeGoals(guildId);
	await purgeContracts(guildId);
	return removed;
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
		{ $inc: { "inventory.$.quantity": -1 }, $unset: { "inventory.$.uses": "", "inventory.$.repairs": "" } },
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

const SALE_TRIES = 20;

/**
 * Takes a whole stack out of the bag and pays what `worth` makes of it in one update, so a stack is sold once and never
 * leaves without its price; answers how many there were. Only for as many as were counted, so one caught meanwhile
 * has it counted again.
 */
export async function sellCatches(
	guildId: string,
	userId: string,
	itemId: string,
	worth: (quantity: number) => number,
): Promise<{ sold: number; coins: number }> {
	const inBag = { $cond: [{ $eq: ["$$stack.itemId", itemId] }, "$$stack.quantity", 0] };
	const counted = { $sum: { $map: { input: { $ifNull: ["$bag", []] }, as: "stack", in: inBag } } };
	for (let attempt = 0; attempt < SALE_TRIES; attempt += 1) {
		const bag = (await findAccount(guildId, userId))?.bag ?? [];
		const sold = bag.reduce((sum, stack) => sum + (stack.itemId === itemId ? stack.quantity : 0), 0);
		if (sold <= 0) return { sold: 0, coins: 0 };
		const coins = worth(sold);
		const done = await movedWith(
			{ guildId, userId },
			{ $expr: { $eq: [counted, sold] } },
			{ "catch-sold": coins },
			{ $pull: { bag: { itemId } } },
		);
		if (done) return { sold, coins };
	}
	throw new Error("A bag kept changing while it was being sold. Nothing was taken.");
}

/** Uses one bait if there is any. */
export async function takeBait(guildId: string, userId: string): Promise<boolean> {
	const result = await Economy.updateOne({ guildId, userId, bait: { $gte: 1 } }, { $inc: { bait: -1 } }).exec();
	return result.modifiedCount === 1;
}

export async function addBait(guildId: string, userId: string, amount: number): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $inc: { bait: amount } }).exec();
}

export async function setFishSpot(guildId: string, userId: string, spotId: string): Promise<void> {
	await Economy.updateOne({ guildId, userId }, { $set: { fishSpot: spotId } }).exec();
}

/** Sells a boat ticket and takes them aboard in one update; false when they cannot pay or still have one. */
export async function buyBoatTicket(
	guildId: string,
	userId: string,
	spotId: string,
	price: number,
	{ now, until }: { now: Date; until: Date },
): Promise<boolean> {
	return movedWith(
		{ guildId, userId },
		{ ...paying(price), boatUntil: { $not: { $gt: now } } },
		{ "boat-ticket": -price },
		{ $set: { boatUntil: until, fishSpot: spotId } },
	);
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

/**
 * Mango takes `share` of the wallet for the stash, at most `cap`, worked out in the update that takes it; answers how
 * much that was. A note of it is left on the account in the same update, so it reaches the stash whatever happens.
 */
export async function takeWalletShare(guildId: string, userId: string, share: number, cap: number): Promise<number> {
	const taken = { $min: [{ $floor: { $multiply: ["$wallet", share] } }, cap] };
	const note = forStash(userId, 0, "stash-robbed");
	const withNote = [{ $mergeObjects: [{ $literal: note }, { amount: taken }] }];
	const before = await Economy.findOneAndUpdate(
		// Enough that the share is at least one meso, so nothing is booked for a wallet it could take nothing from.
		{ guildId, userId, ...OPEN, wallet: { $gte: Math.ceil(1 / share) }, ...hasRoom },
		[
			{
				$set: {
					wallet: { $subtract: ["$wallet", taken] },
					...bookedStage("stash-robbed", { $multiply: [taken, -1] }),
					...stagedAs("held", "stash-robbed", taken),
					owed: { $concatArrays: [{ $ifNull: ["$owed", []] }, withNote] },
				},
			},
		],
		{ returnDocument: "before", updatePipeline: true, projection: { wallet: 1 }, ...DURABLE },
	)
		.lean<Pick<EconomyAccount, "wallet">>()
		.exec();
	if (before === null) {
		await orRefusal(guildId, null);
		return 0;
	}
	const amount = Math.min(Math.floor(before.wallet * share), cap);
	await payOut(accountHolder({ guildId, userId }), { ...note, amount });
	return amount;
}

/** Mango takes some of one kind of catch, worth `amount` to the stash, the same way; false when there are fewer. */
export async function takeCatches(
	guildId: string,
	userId: string,
	{ itemId, quantity }: { itemId: string; quantity: number },
	amount: number,
): Promise<boolean> {
	const note = amount > 0 ? forStash(userId, amount, "stash-catch") : null;
	const book = heldAs({ "stash-catch": amount });
	const result = await Economy.updateOne(
		{ guildId, userId, ...OPEN, ...hasRoom, bag: { $elemMatch: { itemId, quantity: { $gte: quantity } } } },
		{
			$inc: { "bag.$.quantity": -quantity, ...book.$inc },
			$set: book.$set,
			...(note === null ? {} : { $push: { owed: note } }),
		},
		DURABLE,
	).exec();
	if (result.modifiedCount !== 1) {
		await orRefusal(guildId, null);
		return false;
	}
	if (note !== null) await payOut(accountHolder({ guildId, userId }), note);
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
	const book = countedActivity(activityOf(deed), amount, day);
	const count = (): Promise<EconomyAccount | null> =>
		Economy.findOneAndUpdate(
			{ guildId, userId, "quests.day": day },
			{ $inc: { [`deeds.${deed}`]: amount, [`quests.progress.${deed}`]: amount, ...book.$inc }, $set: book.$set },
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

/** Puts one quest in another's place, only while the day's quests are as they were read and neither has been started. */
export async function swapQuest(
	guildId: string,
	userId: string,
	read: { day: string; ids: readonly string[]; swapped: number; facility: number },
	out: { id: string; deed: string },
	into: { id: string; deed: string },
): Promise<boolean> {
	const untouched = { $in: [0, null] };
	const result = await Economy.updateOne(
		{
			guildId,
			userId,
			...OPEN,
			"quests.day": read.day,
			"quests.ids": [...read.ids],
			"quests.claimed": { $ne: out.id },
			"quests.swapped": read.swapped === 0 ? { $in: [null, []] } : { $size: read.swapped },
			[`quests.progress.${out.deed}`]: untouched,
			[`quests.progress.${into.deed}`]: untouched,
			businesses: { $elemMatch: { businessId: "tech_company", facility: read.facility } },
		},
		{
			$set: { "quests.ids": read.ids.map((id) => (id === out.id ? into.id : id)) },
			$push: { "quests.swapped": out.id },
		},
	).exec();
	return result.modifiedCount === 1;
}

/** Pays a finished quest once: it must be today's, unclaimed, and its task count must have reached the target. */
export async function claimQuestReward(
	guildId: string,
	userId: string,
	quest: { day: string; id: string; deed: string; target: number; reward: number },
): Promise<boolean> {
	const book = countedActivity("quests", 1, quest.day);
	return movedWith(
		{ guildId, userId },
		{
			"quests.day": quest.day,
			"quests.ids": quest.id,
			"quests.claimed": { $ne: quest.id },
			[`quests.progress.${quest.deed}`]: { $gte: quest.target },
		},
		{ quest: quest.reward },
		{ $push: { "quests.claimed": quest.id }, $inc: { "deeds.quest": 1, ...book.$inc }, $set: book.$set },
	);
}

/** Pays the bonus for claiming all of a day's quests, once. */
export async function claimQuestBonus(
	guildId: string,
	userId: string,
	day: string,
	size: number,
	bonus: number,
): Promise<boolean> {
	return movedWith(
		{ guildId, userId },
		{ "quests.day": day, "quests.claimed": { $size: size }, "quests.bonus": { $ne: true } },
		{ "quest-bonus": bonus },
		{ $set: { "quests.bonus": true } },
	);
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
		const paid = await movedWith(
			{ guildId, userId },
			{
				[`${field}.week`]: week,
				[`${field}.trips`]: { $gte: minTrips },
				[`${field}.paid`]: { $ne: true },
			},
			{ "weekly-goal": reward },
			{ $set: { [`${field}.paid`]: true }, $addToSet: { cosmetics: titleId } },
		);
		if (paid) return true;
	}
	return false;
}

/** Whether at least `least` people here have used the economy since then. */
export async function hasActiveAccounts(guildId: string, since: Date, least: number): Promise<boolean> {
	return (await Economy.countDocuments({ guildId, lastActive: { $gte: since } }, { limit: least }).exec()) >= least;
}

/** Books one of something the whole server finished, on the account that finished it, with none of its own deeds changed. */
export async function countActivity(guildId: string, userId: string, activity: Activity, day: string): Promise<void> {
	await Economy.updateOne({ guildId, userId }, countedActivity(activity, 1, day)).exec();
}

/**
 * Counts one action towards somebody's part of a contract and answers how much of it counted: `weight`, or less where
 * the limit cuts it, or nothing at the limit. The limit is checked in the update that adds, so no crowd of presses can
 * pass it. A new contract puts the one before aside.
 */
export async function countOwnContract(
	guildId: string,
	userId: string,
	{ turn, part }: { turn: string; part: string },
	weight: number,
	limit: number,
): Promise<{ amount: number; actions: number }> {
	await Economy.updateOne(
		{ guildId, userId, ...OPEN, "contract.turn": { $ne: turn } },
		[
			{
				$set: {
					lastContract: { $ifNull: ["$contract", null] },
					contract: { $literal: { turn, parts: {}, actions: 0, paidFor: 0 } },
				},
			},
		],
		{ updatePipeline: true },
	).exec();
	for (let amount = Math.min(weight, limit); amount > 0; amount -= 1) {
		const counted = await Economy.findOneAndUpdate(
			{
				guildId,
				userId,
				...OPEN,
				"contract.turn": turn,
				[`contract.parts.${part}`]: { $not: { $gt: limit - amount } },
			},
			{ $inc: { [`contract.parts.${part}`]: amount, "contract.actions": 1 } },
			{ returnDocument: "after" },
		)
			.select("contract")
			.lean<Pick<EconomyAccount, "contract">>()
			.exec();
		if (counted !== null) return { amount, actions: counted.contract?.actions ?? 0 };
	}
	return { amount: 0, actions: 0 };
}

/** Pays a share of a filled contract, from what was claimed before up to `to` people's worth, in one update. */
export async function claimContractShare(
	guildId: string,
	userId: string,
	turn: string,
	{ from, to }: { from: number; to: number },
	{ mesos, bait }: { mesos: number; bait: number },
): Promise<boolean> {
	for (const field of ["contract", "lastContract"] as const) {
		const paid = await movedWith(
			{ guildId, userId },
			{
				[`${field}.turn`]: turn,
				[`${field}.actions`]: { $gte: CONTRACT.minActions },
				[`${field}.paidFor`]: from,
			},
			{ "town-contract": mesos },
			{ $set: { [`${field}.paidFor`]: to }, $inc: { bait } },
		);
		if (paid) return true;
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
	return movedWith(
		{ guildId, userId },
		{ ...paying(price), cosmetics: { $ne: cosmetic.id } },
		{ cosmetic: -price },
		{ $push: { cosmetics: cosmetic.id }, $set: { [cosmetic.slot]: cosmetic.id } },
	);
}

/** Gives a title or style without putting it on; false when it is already theirs. */
export async function giveCosmetic(guildId: string, userId: string, id: string, receipt?: string): Promise<boolean> {
	return movedWith(
		{ guildId, userId },
		{ cosmetics: { $ne: id }, ...unreceived(receipt) },
		{},
		{ $push: { cosmetics: id, ...(receipt === undefined ? {} : { received: receipt }) } },
	);
}

/** Gives a pet to somebody without one, or in place of `over`, which is rehomed for `refund` in the same update. */
export async function givePet(
	guildId: string,
	userId: string,
	pet: Pet,
	{ receipt, over }: { receipt?: string; over?: { petId: string; refund: number } } = {},
): Promise<boolean> {
	return movedWith(
		{ guildId, userId },
		{ ...(over === undefined ? { pet: null } : { "pet.petId": over.petId }), ...unreceived(receipt) },
		{ "pet-rehomed": over?.refund ?? 0 },
		{ $set: { pet }, ...(receipt === undefined ? {} : { $push: { received: receipt } }) },
	);
}

/** Pays the mesos won in a giveaway, or what a prize costs in the shop to somebody who could not use it. */
export async function payPrize(guildId: string, userId: string, amount: number, receipt: string): Promise<boolean> {
	return movedWith(
		{ guildId, userId },
		unreceived(receipt),
		{ "giveaway-prize": amount },
		{ $push: { received: receipt } },
	);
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

type Dressed = Pick<EconomyAccount, "userId" | "cosmetics" | "catchLog" | "prestige" | "careers" | "title" | "style">;

/** Those of these members who wear a title or a colour, with what shows that it is still theirs. */
export async function findDressed(guildId: string, userIds: readonly string[]): Promise<Dressed[]> {
	return Economy.find({
		guildId,
		userId: { $in: [...userIds] },
		$or: [{ title: { $type: "string" } }, { style: { $type: "string" } }],
	})
		.select({ userId: 1, cosmetics: 1, catchLog: 1, prestige: 1, careers: 1, title: 1, style: 1 })
		.lean<Dressed[]>()
		.exec();
}

/** Answers whether it is new to them; false for somebody with no account too. */
export async function grantCosmetic(guildId: string, userId: string, id: string): Promise<boolean> {
	return (await Economy.updateOne({ guildId, userId }, { $addToSet: { cosmetics: id } }).exec()).modifiedCount > 0;
}

/** Records a first step and gives its reward in one update, so none is ever paid twice. */
export async function grantFirstStep(
	guildId: string,
	userId: string,
	id: string,
	reward: { mesos?: number; bait?: number; item?: Pick<InventoryItem, "itemId" | "name" | "emoji"> },
): Promise<boolean> {
	const { mesos = 0, bait = 0, item } = reward;
	const where = { firstSteps: { $ne: id } };
	const pays = { "first-step": mesos };
	if (item === undefined) {
		return movedWith({ guildId, userId }, where, pays, { $push: { firstSteps: id }, $inc: { bait } });
	}

	// One held already is stacked; a row used up or added in between is found on the second round.
	for (let round = 0; round < 2; round += 1) {
		const stacked = await movedWith({ guildId, userId }, { ...where, "inventory.itemId": item.itemId }, pays, {
			$push: { firstSteps: id },
			$inc: { "inventory.$.quantity": 1 },
		});
		if (stacked) return true;
		const added = await movedWith({ guildId, userId }, { ...where, "inventory.itemId": { $ne: item.itemId } }, pays, {
			$push: { firstSteps: id, inventory: { ...item, quantity: 1, purchasedAt: new Date() } },
		});
		if (added) return true;
	}
	return false;
}

/** Records an achievement and pays it in one update, so it can never be paid twice. */
export async function grantAchievement(
	guildId: string,
	userId: string,
	id: string,
	reward: number,
	at: Date,
): Promise<boolean> {
	return movedWith(
		{ guildId, userId },
		{ "achievements.id": { $ne: id } },
		{ achievement: reward },
		{ $push: { achievements: { id, at } } },
	);
}

/**
 * Trades money and properties for the next prestige, only while the record is still at `level` and worth `cost`, so a
 * second press, or money spent meanwhile, changes nothing. The bag and today's quest progress go too, or they could be
 * saved up and paid at the higher rate.
 */
export async function prestigeAccount(
	guildId: string,
	userId: string,
	level: number,
	cost: number,
	startingWallet: number,
): Promise<boolean> {
	const result = await Economy.updateOne(
		{
			guildId,
			userId,
			...OPEN,
			...(level === 0 ? { prestige: { $in: [0, null] } } : { prestige: level }),
			$expr: { $gte: [{ $add: [LIQUID, PROPERTY] }, cost] },
		},
		[
			{
				$set: {
					...bookedStage("prestige", { $subtract: [startingWallet + ECONOMY.startingBank, LIQUID] }),
					...stagedAs("property", "prestige", { $multiply: [PROPERTY, -1] }),
					prestige: level + 1,
					wallet: startingWallet,
					bank: ECONOMY.startingBank,
					house: null,
					businesses: [],
					bag: [],
					quests: {
						$cond: [
							{ $eq: [{ $type: "$quests" }, "object"] },
							{ $mergeObjects: ["$quests", { progress: { $literal: {} } }] },
							"$quests",
						],
					},
				},
			},
		],
		{ updatePipeline: true },
	).exec();
	return (await orRefusal(guildId, result.modifiedCount === 1 ? true : null)) ?? false;
}
