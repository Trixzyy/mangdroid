import { isDuplicateKey } from "@database/duplicateKey.util";
import { Heist, type HeistRecord } from "@database/models/heist.schema";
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

/** Moves a forming heist on to playing; only the caller that gets the record back may settle it. */
export async function claimHeist(guildId: string): Promise<HeistRecord | null> {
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

/** Gives every stake still held back to its owner, then forgets the heist. */
export async function refundHeist(guildId: string): Promise<string[]> {
	const heist = await findHeist(guildId);
	if (heist === null) return [];

	const refunded: string[] = [];
	for (const { userId } of heist.crew) {
		if (!(await takeFromCrew(guildId, userId))) continue;
		await adjustWallet(guildId, userId, heist.stake);
		refunded.push(userId);
	}

	await deleteHeist(guildId);
	return refunded;
}

/** Leaving a server hands every escrowed stake back, since the economy records stay. */
export async function purgeHeists(guildId: string): Promise<void> {
	await refundHeist(guildId);
}
