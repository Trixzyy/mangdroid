import { isDuplicateKey } from "@database/duplicateKey.util";
import { Heist, type HeistGear, type HeistRecord } from "@database/models/heist.schema";
import { economyLocked, refuseWhileLocked } from "@database/repositories/economyLockRepository";
import { adjustWallet } from "@database/repositories/economyRepository";

const LEAN = { returnDocument: "after" as const, lean: true as const };

export type NewHeist = Pick<HeistRecord, "guildId" | "channelId" | "leaderId" | "stake" | "startsAt">;

/** Claims the server's one heist slot with the leader in the crew; null when another heist already holds it. */
export async function openHeist(heist: NewHeist): Promise<HeistRecord | null> {
	try {
		const created = await Heist.create({ ...heist, crew: [{ userId: heist.leaderId, joinedAt: new Date() }] });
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

/** Adds somebody to a forming crew, in the one update that checks they are not in it and that it has room. */
export async function joinCrew(guildId: string, userId: string, maxCrew: number): Promise<HeistRecord | null> {
	return Heist.findOneAndUpdate(
		{ guildId, status: "forming", "crew.userId": { $ne: userId }, [`crew.${String(maxCrew - 1)}`]: { $exists: false } },
		{ $push: { crew: { userId, joinedAt: new Date() } } },
		LEAN,
	)
		.lean<HeistRecord>()
		.exec();
}

/** Records gear somebody in the crew has paid for, only while the heist is forming and has none. */
export async function addGear(guildId: string, gear: HeistGear): Promise<HeistRecord | null> {
	return Heist.findOneAndUpdate(
		{ guildId, status: "forming", "crew.userId": gear.userId, gear: null },
		{ $set: { gear } },
		LEAN,
	)
		.lean<HeistRecord>()
		.exec();
}

/** Takes the gear off the heist; only the call that gets it back may settle what is held for it. */
export async function takeGear(guildId: string): Promise<HeistGear | null> {
	const before = await Heist.findOneAndUpdate(
		{ guildId, gear: { $ne: null } },
		{ $set: { gear: null } },
		{ returnDocument: "before", projection: { gear: 1 } },
	)
		.lean<Pick<HeistRecord, "gear">>()
		.exec();
	return before?.gear ?? null;
}

/** Moves a forming heist on to playing; only the caller that gets the record back may settle it. */
export async function claimHeist(guildId: string): Promise<HeistRecord | null> {
	await refuseWhileLocked(guildId);
	return Heist.findOneAndUpdate({ guildId, status: "forming" }, { $set: { status: "playing" } }, LEAN)
		.lean<HeistRecord>()
		.exec();
}

/** Takes one member off the crew; true only for the call that did it, which is the one that may pay them. */
export async function takeFromCrew(guildId: string, userId: string): Promise<boolean> {
	const result = await Heist.updateOne({ guildId, "crew.userId": userId }, { $pull: { crew: { userId } } }).exec();
	return result.modifiedCount === 1;
}

export async function deleteHeist(guildId: string): Promise<void> {
	await Heist.deleteOne({ guildId }).exec();
}

/** Gives every stake and any gear money still held back to its owner, then forgets the heist. */
export async function refundHeist(guildId: string): Promise<string[]> {
	const heist = await findHeist(guildId);
	if (heist === null) return [];
	await refuseWhileLocked(guildId);

	const refunded: string[] = [];
	for (const { userId } of heist.crew) {
		if (!(await takeFromCrew(guildId, userId))) continue;
		await adjustWallet(guildId, userId, heist.stake, "heist-stake-back");
		refunded.push(userId);
	}

	const gear = await takeGear(guildId);
	if (gear !== null) await adjustWallet(guildId, gear.userId, gear.held, "heist-gear-back");

	await deleteHeist(guildId);
	return refunded;
}

/** Leaving a server hands every escrowed stake back, since the economy records stay. */
export async function purgeHeists(guildId: string): Promise<void> {
	if (await economyLocked(guildId)) await deleteHeist(guildId);
	else await refundHeist(guildId);
}
