import { randomUUID } from "node:crypto";
import { isDuplicateKey } from "@database/duplicateKey.util";
import { DURABLE, heldAs, owing, rebooked } from "@database/economyBook.util";
import { Heist, type HeistGear, type HeistRecord } from "@database/models/heist.schema";
import { HELD } from "@database/moneyHeld.util";
import { hasRoom, heistHolder } from "@database/repositories/economyDayRepository";
import { economyLocked, refuseWhileLocked } from "@database/repositories/economyLockRepository";
import { type Accepting, payOut, writeHolding } from "@database/repositories/moneyRepository";

const LEAN = { returnDocument: "after" as const, lean: true as const };

/** One that is done only waits for its last payouts, and nothing but the writer may see it. */
const UNDER_WAY = { status: { $ne: "done" as const } };

export type NewHeist = Pick<HeistRecord, "guildId" | "channelId" | "leaderId" | "stake" | "startsAt">;

/** Makes the server's one record when it has none: a heist that is done, names nobody and holds nothing. */
export async function makeHeistPlace(guildId: string): Promise<void> {
	const empty = { channelId: "0", leaderId: "0", stake: 1, startsAt: new Date(0), crew: [], status: "done" as const };
	try {
		await Heist.updateOne(
			{ guildId },
			{ $setOnInsert: { ...empty, mark: randomUUID(), unwritten: true } },
			{ upsert: true, setDefaultsOnInsert: true, ...DURABLE },
		).exec();
	} catch (error) {
		if (!isDuplicateKey(error)) throw error;
	}
}

/**
 * Claims the server's one heist slot with the leader, whose stake it takes in, in the crew; null when another heist
 * holds it. It takes the place of one that is done, and the payouts that one still owes stay on the record, up to
 * `OWED_LIMIT` of them.
 */
export async function openHeist(heist: NewHeist, on?: Accepting): Promise<HeistRecord | null> {
	if (on === undefined) await makeHeistPlace(heist.guildId);
	const crew = [{ userId: heist.leaderId, joinedAt: new Date() }];
	const book = heldAs({ "heist-stake": heist.stake });
	return Heist.findOneAndUpdate(
		{ guildId: heist.guildId, status: "done", ...hasRoom, ...on?.where },
		{
			$set: { ...heist, crew, gear: null, messageId: null, status: "forming", ...book.$set },
			$inc: book.$inc,
			$push: { ...on?.$push },
		},
		{ ...LEAN, ...DURABLE },
	)
		.lean<HeistRecord>()
		.exec();
}

export async function findHeist(guildId: string): Promise<HeistRecord | null> {
	return Heist.findOne({ guildId, ...UNDER_WAY })
		.lean<HeistRecord>()
		.exec();
}

export async function listHeists(): Promise<HeistRecord[]> {
	return Heist.find(UNDER_WAY).lean<HeistRecord[]>().exec();
}

export async function setHeistMessage(guildId: string, messageId: string): Promise<void> {
	await Heist.updateOne({ guildId, ...UNDER_WAY }, { $set: { messageId } }).exec();
}

/** Adds somebody and takes their stake in, in the one update that checks they are not in the crew and it has room. */
export async function joinCrew(
	guildId: string,
	userId: string,
	stake: number,
	maxCrew: number,
	on?: Accepting,
): Promise<HeistRecord | null> {
	const book = heldAs({ "heist-stake": stake });
	return Heist.findOneAndUpdate(
		{
			guildId,
			status: "forming",
			// A heist that ended meanwhile may have been followed by one with another stake.
			stake,
			"crew.userId": { $ne: userId },
			[`crew.${String(maxCrew - 1)}`]: { $exists: false },
			...on?.where,
		},
		{ $push: { crew: { userId, joinedAt: new Date() }, ...on?.$push }, $inc: book.$inc, $set: book.$set },
		{ ...LEAN, ...DURABLE },
	)
		.lean<HeistRecord>()
		.exec();
}

/** Records gear and takes in what somebody in the crew paid for it, only while the heist is forming and has none. */
export async function addGear(guildId: string, gear: HeistGear, on?: Accepting): Promise<HeistRecord | null> {
	const book = heldAs({ "heist-gear": gear.held });
	return Heist.findOneAndUpdate(
		{ guildId, status: "forming", "crew.userId": gear.userId, gear: null, ...on?.where },
		{ $set: { gear, ...book.$set }, $inc: book.$inc, $push: { ...on?.$push } },
		{ ...LEAN, ...DURABLE },
	)
		.lean<HeistRecord>()
		.exec();
}

/**
 * Takes the gear off the heist and `price` out of what it held, and pays the buyer the rest; true only for the call
 * that did it.
 */
export async function settleGear(guildId: string, gear: HeistGear, price: number): Promise<boolean> {
	const book = heldAs({ "gear-used": -price });
	const rest = gear.held > price ? owing(gear.userId, { "heist-gear-back": gear.held - price }) : null;
	const result = await Heist.updateOne(
		{ guildId, "gear.userId": gear.userId, "gear.held": gear.held },
		{
			$set: { gear: null, unwritten: true, ...book.$set },
			$inc: book.$inc,
			...(rest === null ? {} : { $push: { owed: rest } }),
		},
		DURABLE,
	).exec();
	if (result.modifiedCount !== 1) return false;
	if (rest !== null) await payOut(heistHolder(guildId), rest);
	return true;
}

/** Moves a forming heist on to playing; only the caller that gets the record back may settle it. */
export async function claimHeist(guildId: string): Promise<HeistRecord | null> {
	await refuseWhileLocked(guildId);
	return Heist.findOneAndUpdate({ guildId, status: "forming" }, { $set: { status: "playing" } }, LEAN)
		.lean<HeistRecord>()
		.exec();
}

/** Takes one member off the heist and their stake with them, lost; true only for the call that did it. */
export async function loseStake(guildId: string, userId: string): Promise<boolean> {
	const crew = { $filter: { input: "$crew", cond: { $ne: ["$$this.userId", userId] } } };
	const result = await Heist.updateOne(
		{ guildId, "crew.userId": userId },
		rebooked(HELD.heist, "heist-lost", { crew }),
		{ updatePipeline: true },
	).exec();
	return result.modifiedCount === 1;
}

/**
 * Takes one member off the heist and pays them their stake and what it won; true only for the call that did it. The
 * payout is written on the heist in the update that takes them off, so from then on it arrives whatever happens.
 */
export async function payCrew(guildId: string, userId: string, stake: number, won = 0): Promise<boolean> {
	const note = owing(userId, { "heist-stake-back": stake, "heist-won": won });
	const result = await Heist.updateOne(
		{ guildId, stake, "crew.userId": userId },
		{ $pull: { crew: { userId } }, $push: { owed: note }, $set: { unwritten: true } },
		DURABLE,
	).exec();
	if (result.modifiedCount !== 1) return false;
	await payOut(heistHolder(guildId), note);
	return true;
}

/**
 * Ends a heist that has been claimed, and forgets it once its totals are written and everybody is paid, which the
 * writer sees to when it cannot be now. Anything it still holds has nobody left to go back to.
 */
export async function deleteHeist(guildId: string): Promise<void> {
	await Heist.updateOne(
		{ guildId, status: "playing" },
		rebooked(HELD.heist, "held-closed", { status: "done", crew: [], gear: null }),
		{ updatePipeline: true, ...DURABLE },
	).exec();
	await writeHolding(heistHolder(guildId));
}

/** Closed to anybody joining, whose stake would otherwise go with the record. */
async function closeToJoining(guildId: string): Promise<HeistRecord | null> {
	return Heist.findOneAndUpdate({ guildId, ...UNDER_WAY }, { $set: { status: "playing" } }, LEAN)
		.lean<HeistRecord>()
		.exec();
}

/** Gives every stake and any gear money still held back to its owner, then forgets the heist. */
export async function refundHeist(guildId: string): Promise<string[]> {
	await refuseWhileLocked(guildId);
	const heist = await closeToJoining(guildId);
	if (heist === null) return [];

	const refunded: string[] = [];
	for (const { userId } of heist.crew) {
		if (await payCrew(guildId, userId, heist.stake)) refunded.push(userId);
	}
	if (heist.gear) await settleGear(guildId, heist.gear, 0);

	await deleteHeist(guildId);
	return refunded;
}

/** Leaving a server hands every escrowed stake back, since the economy records stay. */
export async function purgeHeists(guildId: string): Promise<void> {
	if (await economyLocked(guildId)) {
		await closeToJoining(guildId);
		await deleteHeist(guildId);
	} else await refundHeist(guildId);
}
