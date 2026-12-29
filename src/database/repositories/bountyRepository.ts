import { isDuplicateKey } from "@database/duplicateKey.util";
import { heldAs, rebooked } from "@database/economyBook.util";
import {
	Bounty,
	type BountyPoster,
	type BountyRaider,
	type BountyRecord,
	type RaidOutcome,
} from "@database/models/bounty.schema";
import { HELD } from "@database/moneyHeld.util";
import { bountyHolder, flushWaiting, NOTHING_WAITING } from "@database/repositories/economyDayRepository";
import { economyLocked, refuseWhileLocked } from "@database/repositories/economyLockRepository";
import { adjustWallet, payWallet } from "@database/repositories/economyRepository";

const LEAN = { returnDocument: "after" as const, lean: true as const };

/** Adds to the pot on a member, one row per poster; null while a raid on them is forming or settling. */
export async function addToBounty(
	guildId: string,
	targetId: string,
	posterId: string,
	amount: number,
): Promise<BountyRecord | null> {
	const book = heldAs({ "bounty-posted": amount });
	for (let round = 0; round < 2; round += 1) {
		const topped = await Bounty.findOneAndUpdate(
			{ guildId, targetId, status: "open", "posters.userId": posterId },
			{ $inc: { pot: amount, "posters.$.amount": amount, ...book.$inc }, $set: book.$set },
			LEAN,
		)
			.lean<BountyRecord>()
			.exec();
		if (topped !== null) return topped;

		try {
			// A record already raiding matches nothing, so the upsert's insert meets the unique index and is refused.
			const added = await Bounty.findOneAndUpdate(
				{ guildId, targetId, status: "open", "posters.userId": { $ne: posterId } },
				{
					$inc: { pot: amount, ...book.$inc },
					$push: { posters: { userId: posterId, amount } },
					$set: book.$set,
				},
				{ ...LEAN, upsert: true },
			)
				.lean<BountyRecord>()
				.exec();
			if (added !== null) return added;
		} catch (error) {
			if (!isDuplicateKey(error)) throw error;
			const current = await findBounty(guildId, targetId);
			if (current !== null && current.status !== "open") return null;
		}
	}
	return null;
}

export async function findBounty(guildId: string, targetId: string): Promise<BountyRecord | null> {
	return Bounty.findOne({ guildId, targetId }).lean<BountyRecord>().exec();
}

/** The biggest pots in a server, raids under way included. */
export async function listBounties(guildId: string, limit: number): Promise<BountyRecord[]> {
	return Bounty.find({ guildId, $or: [{ pot: { $gt: 0 } }, { status: { $ne: "open" } }] })
		.sort({ pot: -1, "raid.pot": -1 })
		.limit(limit)
		.lean<BountyRecord[]>()
		.exec();
}

/** Every raid still recorded as forming or settling, which only a restart leaves behind. */
export async function listRaids(): Promise<BountyRecord[]> {
	return Bounty.find({ status: { $ne: "open" } })
		.lean<BountyRecord[]>()
		.exec();
}

export interface NewRaid {
	channelId: string;
	leaderId: string;
	stake: number;
	startsAt: Date;
}

/**
 * Starts a raid with its leader, whose stake is already taken, in the crew: only on an open pot not raided since
 * `raidableBefore`, and never by a poster.
 */
export async function openRaid(
	guildId: string,
	targetId: string,
	raid: NewRaid,
	raidableBefore: Date,
): Promise<BountyRecord | null> {
	const book = heldAs({ "raid-stake": raid.stake });
	return Bounty.findOneAndUpdate(
		{
			guildId,
			targetId,
			status: "open",
			pot: { $gt: 0 },
			"posters.userId": { $ne: raid.leaderId },
			$or: [{ lastRaidAt: null }, { lastRaidAt: { $lte: raidableBefore } }],
		},
		{
			$set: {
				...book.$set,
				status: "raiding",
				raid: {
					channelId: raid.channelId,
					messageId: null,
					leaderId: raid.leaderId,
					crew: [{ userId: raid.leaderId, stake: raid.stake, joinedAt: new Date() }],
					startsAt: raid.startsAt,
					outcome: null,
					odds: null,
					pot: 0,
					posters: [],
				},
			},
			$inc: book.$inc,
		},
		LEAN,
	)
		.lean<BountyRecord>()
		.exec();
}

export async function setRaidMessage(guildId: string, targetId: string, messageId: string): Promise<void> {
	await Bounty.updateOne({ guildId, targetId, status: "raiding" }, { $set: { "raid.messageId": messageId } }).exec();
}

/** Adds a raider in the one update that checks the raid is forming, has room, and that they are no poster or raider. */
export async function joinRaid(
	guildId: string,
	targetId: string,
	userId: string,
	stake: number,
	maxCrew: number,
): Promise<BountyRecord | null> {
	const book = heldAs({ "raid-stake": stake });
	return Bounty.findOneAndUpdate(
		{
			guildId,
			targetId,
			status: "raiding",
			"raid.crew.userId": { $ne: userId },
			"posters.userId": { $ne: userId },
			[`raid.crew.${String(maxCrew - 1)}`]: { $exists: false },
		},
		{ $push: { "raid.crew": { userId, stake, joinedAt: new Date() } }, $inc: book.$inc, $set: book.$set },
		LEAN,
	)
		.lean<BountyRecord>()
		.exec();
}

/**
 * Moves a forming raid on to settling with its outcome, holding the pot on the raid while it is paid out; only the
 * caller that gets the record back may settle it.
 */
export async function claimRaid(
	guildId: string,
	targetId: string,
	outcome: RaidOutcome,
	odds: number | null,
	raidedAt: Date | null,
): Promise<BountyRecord | null> {
	await refuseWhileLocked(guildId);
	const forming = await Bounty.findOne({ guildId, targetId, status: "raiding" }).lean<BountyRecord>().exec();
	if (forming === null) return null;

	return Bounty.findOneAndUpdate(
		{ guildId, targetId, status: "raiding", pot: forming.pot },
		{
			$set: {
				status: "settling",
				pot: 0,
				posters: [],
				"raid.outcome": outcome,
				"raid.odds": odds,
				"raid.pot": forming.pot,
				"raid.posters": forming.posters,
				...(raidedAt !== null ? { lastRaidAt: raidedAt } : {}),
			},
		},
		LEAN,
	)
		.lean<BountyRecord>()
		.exec();
}

/** Adds a won raid's loot and each raider's share in one update; false when somebody else finished it meanwhile. */
export async function addLoot(guildId: string, targetId: string, loot: number, share: number): Promise<boolean> {
	const book = heldAs({ "raid-loot-lost": loot });
	const result = await Bounty.updateOne(
		{ guildId, targetId, status: "settling", "raid.outcome": "won", "raid.share": null },
		{ $inc: { "raid.pot": loot, ...book.$inc }, $set: { "raid.share": share, ...book.$set } },
	).exec();
	return result.modifiedCount === 1;
}

/**
 * Takes one raider's stake, and `share` of the pot, off the raid; true only for the call that did it, which is the one
 * that may pay them.
 */
export async function takeRaider(
	guildId: string,
	targetId: string,
	{ userId, stake }: BountyRaider,
	as: "raid-stake-back" | "raid-defended" | "held-closed",
	share = 0,
): Promise<boolean> {
	const book = heldAs({ [as]: -stake, "raid-won": -share });
	const result = await Bounty.updateOne(
		{ guildId, targetId, "raid.crew": { $elemMatch: { userId, stake } } },
		{ $pull: { "raid.crew": { userId } }, $inc: { "raid.pot": -share, ...book.$inc }, $set: book.$set },
	).exec();
	return result.modifiedCount === 1;
}

/** Takes one poster's money out of the raid's pot, `back` of it to pay them; true only for the call that did it. */
export async function takeRaidPoster(
	guildId: string,
	targetId: string,
	{ userId, amount }: BountyPoster,
	back: number,
): Promise<boolean> {
	const book = heldAs({ "bounty-back": -back, "bounty-fee": back - amount });
	const result = await Bounty.updateOne(
		{ guildId, targetId, "raid.posters": { $elemMatch: { userId, amount } } },
		{ $pull: { "raid.posters": { userId } }, $inc: { "raid.pot": -amount, ...book.$inc }, $set: book.$set },
	).exec();
	return result.modifiedCount === 1;
}

/** Ends a settling raid; with `keepPot`, what its posters put in goes back into the pot for the next one. */
export async function finishRaid(guildId: string, targetId: string, keepPot: boolean): Promise<void> {
	const kept = keepPot
		? { pot: { $sum: "$raid.posters.amount" }, posters: { $ifNull: ["$raid.posters", []] } }
		: { pot: 0, posters: [] };
	await Bounty.updateOne(
		{ guildId, targetId, status: "settling" },
		rebooked(HELD.bounty, "pot-left", { status: "open", raid: null, ...kept }),
		{ updatePipeline: true },
	).exec();
}

async function takePoster(
	guildId: string,
	targetId: string,
	{ userId, amount }: BountyPoster,
	as: "bounty-back" | "held-closed",
): Promise<boolean> {
	const book = heldAs({ [as]: -amount });
	const taken = await Bounty.updateOne(
		{ guildId, targetId, posters: { $elemMatch: { userId, amount } } },
		{ $pull: { posters: { userId } }, $inc: { pot: -amount, ...book.$inc }, $set: book.$set },
	).exec();
	return taken.modifiedCount === 1;
}

const CLOSING_ROUNDS = 5;

/** Hands every held stake and every share of the pot back in full, then forgets the record. */
async function refundAndDrop(guildId: string, targetId: string): Promise<void> {
	// Read again each round, so somebody who joined or paid in meanwhile gets theirs back too.
	for (let round = 0; round < CLOSING_ROUNDS; round += 1) {
		const record = await findBounty(guildId, targetId);
		if (record === null) return;
		// Delete my data still ends the bounty in a server whose economy is shut, where nobody can be paid.
		const pays = !(await economyLocked(guildId));
		// Once a won raid has its shares, the pot is the crew's, and some of it may be paid out already.
		const shared = record.raid?.share ?? null;
		const share = pays ? (shared ?? 0) : 0;
		for (const raider of record.raid?.crew ?? []) {
			if (!(await takeRaider(guildId, targetId, raider, pays ? "raid-stake-back" : "held-closed", share))) continue;
			if (pays) await payWallet(guildId, raider.userId, { "raid-stake-back": raider.stake, "raid-won": share });
		}
		for (const poster of pays && shared === null ? (record.raid?.posters ?? []) : []) {
			if (!(await takeRaidPoster(guildId, targetId, poster, poster.amount))) continue;
			await adjustWallet(guildId, poster.userId, poster.amount, "bounty-back");
		}
		for (const poster of record.posters) {
			if (!(await takePoster(guildId, targetId, poster, pays ? "bounty-back" : "held-closed"))) continue;
			if (pays) await adjustWallet(guildId, poster.userId, poster.amount, "bounty-back");
		}
		const nobody = { "raid.crew.0": { $exists: false }, "posters.0": { $exists: false } };
		await Bounty.updateOne(
			{ guildId, targetId, ...nobody, $or: [{ pot: { $gt: 0 } }, { "raid.pot": { $gt: 0 } }] },
			rebooked(HELD.bounty, "held-closed", { pot: 0, status: "open", raid: null }),
			{ updatePipeline: true },
		).exec();
		await flushWaiting(bountyHolder(guildId, targetId));
		await Bounty.deleteOne({
			guildId,
			targetId,
			...nobody,
			pot: 0,
			"raid.pot": { $in: [0, null] },
			...NOTHING_WAITING,
		}).exec();
	}
	if ((await findBounty(guildId, targetId)) !== null) {
		throw new Error("A bounty could not be ended yet: money on it kept arriving.");
	}
}

/** Leaving a server hands every pot and stake back, since the economy records stay. */
export async function purgeBounties(guildId: string): Promise<void> {
	for (const targetId of await Bounty.distinct("targetId", { guildId }).exec()) await refundAndDrop(guildId, targetId);
}

/** Delete my data ends every bounty on the person, giving the posters and any raiders their money back. */
export async function dropBountiesOn(userId: string): Promise<void> {
	for (const guildId of await Bounty.distinct("guildId", { targetId: userId }).exec())
		await refundAndDrop(guildId, userId);
}
