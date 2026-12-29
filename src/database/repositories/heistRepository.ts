import { isDuplicateKey } from "@database/duplicateKey.util";
import { heldAs, openedHolding, rebooked } from "@database/economyBook.util";
import { Heist, type HeistGear, type HeistRecord } from "@database/models/heist.schema";
import { HELD } from "@database/moneyHeld.util";
import { flushWaiting, heistHolder, NOTHING_WAITING } from "@database/repositories/economyDayRepository";
import { economyLocked, refuseWhileLocked } from "@database/repositories/economyLockRepository";
import { adjustWallet } from "@database/repositories/economyRepository";

const LEAN = { returnDocument: "after" as const, lean: true as const };

export type NewHeist = Pick<HeistRecord, "guildId" | "channelId" | "leaderId" | "stake" | "startsAt">;

/**
 * Claims the server's one heist slot with the leader, whose stake is already taken, in the crew; null when another
 * heist already holds it.
 */
export async function openHeist(heist: NewHeist): Promise<HeistRecord | null> {
	try {
		const created = await Heist.create({
			...heist,
			crew: [{ userId: heist.leaderId, joinedAt: new Date() }],
			...openedHolding({ "heist-stake": heist.stake }),
		});
		return created.toObject();
	} catch (error) {
		if (isDuplicateKey(error)) return null;
		throw error;
	}
}

export async function findHeist(guildId: string): Promise<HeistRecord | null> {
	return Heist.findOne({ guildId }).lean<HeistRecord>().exec();
}

export async function listHeists(): Promise<HeistRecord[]> {
	return Heist.find({}).lean<HeistRecord[]>().exec();
}

export async function setHeistMessage(guildId: string, messageId: string): Promise<void> {
	await Heist.updateOne({ guildId }, { $set: { messageId } }).exec();
}

/** Adds somebody who has paid their stake, in the one update that checks they are not in the crew and it has room. */
export async function joinCrew(
	guildId: string,
	userId: string,
	stake: number,
	maxCrew: number,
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
		},
		{ $push: { crew: { userId, joinedAt: new Date() } }, $inc: book.$inc, $set: book.$set },
		LEAN,
	)
		.lean<HeistRecord>()
		.exec();
}

/** Records gear somebody in the crew has paid for, only while the heist is forming and has none. */
export async function addGear(guildId: string, gear: HeistGear): Promise<HeistRecord | null> {
	const book = heldAs({ "heist-gear": gear.held });
	return Heist.findOneAndUpdate(
		{ guildId, status: "forming", "crew.userId": gear.userId, gear: null },
		{ $set: { gear, ...book.$set }, $inc: book.$inc },
		LEAN,
	)
		.lean<HeistRecord>()
		.exec();
}

/** Takes the gear off the heist and `price` out of what it held; only the call that gets it back may pay the rest. */
export async function takeGear(guildId: string, gear: HeistGear, price: number): Promise<boolean> {
	const book = heldAs({ "gear-used": -price, "heist-gear-back": price - gear.held });
	const result = await Heist.updateOne(
		{ guildId, "gear.userId": gear.userId, "gear.held": gear.held },
		{ $set: { gear: null, ...book.$set }, $inc: book.$inc },
	).exec();
	return result.modifiedCount === 1;
}

/** Moves a forming heist on to playing; only the caller that gets the record back may settle it. */
export async function claimHeist(guildId: string): Promise<HeistRecord | null> {
	await refuseWhileLocked(guildId);
	return Heist.findOneAndUpdate({ guildId, status: "forming" }, { $set: { status: "playing" } }, LEAN)
		.lean<HeistRecord>()
		.exec();
}

/** Takes one member and their stake off the heist; true only for the call that did it, which is the one that may pay. */
export async function takeFromCrew(
	guildId: string,
	userId: string,
	as: "heist-stake-back" | "heist-lost",
): Promise<boolean> {
	const crew = { $filter: { input: "$crew", cond: { $ne: ["$$this.userId", userId] } } };
	const result = await Heist.updateOne({ guildId, "crew.userId": userId }, rebooked(HELD.heist, as, { crew }), {
		updatePipeline: true,
	}).exec();
	return result.modifiedCount === 1;
}

const CLOSING_ROUNDS = 5;

/** Forgets a heist once its totals are written. Anything it still holds has nobody left to go back to. */
export async function deleteHeist(guildId: string): Promise<void> {
	const empty = { "crew.0": { $exists: false }, gear: null };
	for (let round = 0; round < CLOSING_ROUNDS; round += 1) {
		await Heist.updateOne(
			{ guildId, $or: [{ "crew.0": { $exists: true } }, { gear: { $ne: null } }] },
			rebooked(HELD.heist, "held-closed", { status: "playing", crew: [], gear: null }),
			{ updatePipeline: true },
		).exec();
		await flushWaiting(heistHolder(guildId));
		await Heist.deleteOne({ guildId, ...empty, ...NOTHING_WAITING }).exec();
		if ((await Heist.exists({ guildId }).exec()) === null) return;
	}
	throw new Error("A heist could not be deleted yet. It is tried again.");
}

/** Gives every stake and any gear money still held back to its owner, then forgets the heist. */
export async function refundHeist(guildId: string): Promise<string[]> {
	await refuseWhileLocked(guildId);
	// Closed to anybody joining, whose stake would otherwise go with the record.
	const heist = await Heist.findOneAndUpdate({ guildId }, { $set: { status: "playing" } }, LEAN)
		.lean<HeistRecord>()
		.exec();
	if (heist === null) return [];

	const refunded: string[] = [];
	for (const { userId } of heist.crew) {
		if (!(await takeFromCrew(guildId, userId, "heist-stake-back"))) continue;
		await adjustWallet(guildId, userId, heist.stake, "heist-stake-back");
		refunded.push(userId);
	}

	const { gear } = heist;
	if (gear && (await takeGear(guildId, gear, 0))) {
		await adjustWallet(guildId, gear.userId, gear.held, "heist-gear-back");
	}

	await deleteHeist(guildId);
	return refunded;
}

/** Leaving a server hands every escrowed stake back, since the economy records stay. */
export async function purgeHeists(guildId: string): Promise<void> {
	if (await economyLocked(guildId)) await deleteHeist(guildId);
	else await refundHeist(guildId);
}
