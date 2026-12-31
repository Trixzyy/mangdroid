import { randomUUID } from "node:crypto";
import { isDuplicateKey } from "@database/duplicateKey.util";
import { DURABLE, heldAs, owing, rebooked } from "@database/economyBook.util";
import {
	Bounty,
	type BountyPoster,
	type BountyRaider,
	type BountyRecord,
	type RaidOutcome,
} from "@database/models/bounty.schema";
import { type OwedNote } from "@database/models/moneyBook.schema";
import { HELD } from "@database/moneyHeld.util";
import { bountyHolder, hasRoom } from "@database/repositories/economyDayRepository";
import { economyLocked, refuseWhileLocked } from "@database/repositories/economyLockRepository";
import { type Accepting, payOut, writeHolding } from "@database/repositories/moneyRepository";

const LEAN = { returnDocument: "after" as const, lean: true as const };

/** With its own id, which money on its way to it is noted under. */
export type StoredBounty = BountyRecord & { _id: unknown };

/** The id of the bounty on a member, made with nothing in it when there is none; the writer clears one left empty. */
export async function openBounty(guildId: string, targetId: string): Promise<string> {
	const find = (): Promise<{ _id: unknown } | null> =>
		Bounty.findOneAndUpdate(
			{ guildId, targetId },
			{ $setOnInsert: { status: "open", pot: 0, posters: [], mark: randomUUID(), unwritten: true } },
			{ ...LEAN, ...DURABLE, upsert: true, setDefaultsOnInsert: true, projection: { _id: 1 } },
		)
			.lean<{ _id: unknown }>()
			.exec();
	try {
		return String((await find())?._id);
	} catch (error) {
		// Somebody else made it at the same moment.
		if (!isDuplicateKey(error)) throw error;
		return String((await find())?._id);
	}
}

/** Adds to the pot on a member, one row per poster; null while a raid on them is forming or settling. */
export async function addToBounty(
	guildId: string,
	targetId: string,
	posterId: string,
	amount: number,
	on?: Accepting,
): Promise<BountyRecord | null> {
	if (on === undefined) await openBounty(guildId, targetId);
	const open = { guildId, targetId, status: "open" as const, ...on?.where };
	const book = heldAs({ "bounty-posted": amount });
	for (let round = 0; round < 2; round += 1) {
		const topped = await Bounty.findOneAndUpdate(
			{ ...open, "posters.userId": posterId },
			{
				$inc: { pot: amount, "posters.$.amount": amount, ...book.$inc },
				$push: { ...on?.$push },
				$set: book.$set,
			},
			{ ...LEAN, ...DURABLE },
		)
			.lean<BountyRecord>()
			.exec();
		if (topped !== null) return topped;

		const added = await Bounty.findOneAndUpdate(
			{ ...open, "posters.userId": { $ne: posterId } },
			{
				$inc: { pot: amount, ...book.$inc },
				$push: { posters: { userId: posterId, amount }, ...on?.$push },
				$set: book.$set,
			},
			{ ...LEAN, ...DURABLE },
		)
			.lean<BountyRecord>()
			.exec();
		if (added !== null) return added;
	}
	return null;
}

export async function findBounty(guildId: string, targetId: string): Promise<StoredBounty | null> {
	return Bounty.findOne({ guildId, targetId }).lean<StoredBounty>().exec();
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
export async function listRaids(): Promise<StoredBounty[]> {
	return Bounty.find({ status: { $ne: "open" } })
		.lean<StoredBounty[]>()
		.exec();
}

export interface NewRaid {
	channelId: string;
	leaderId: string;
	stake: number;
	startsAt: Date;
}

/**
 * Starts a raid with its leader, whose stake it takes in, in the crew: only on an open pot not raided since
 * `raidableBefore`, never by a poster, and not while `OWED_LIMIT` payouts wait on it.
 */
export async function openRaid(
	guildId: string,
	targetId: string,
	raid: NewRaid,
	raidableBefore: Date,
	on?: Accepting,
): Promise<BountyRecord | null> {
	const book = heldAs({ "raid-stake": raid.stake });
	return Bounty.findOneAndUpdate(
		{
			guildId,
			targetId,
			status: "open",
			pot: { $gt: 0 },
			"posters.userId": { $ne: raid.leaderId },
			...hasRoom,
			$or: [{ lastRaidAt: null }, { lastRaidAt: { $lte: raidableBefore } }],
			...on?.where,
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
			$push: { ...on?.$push },
		},
		{ ...LEAN, ...DURABLE },
	)
		.lean<BountyRecord>()
		.exec();
}

export async function setRaidMessage(guildId: string, targetId: string, messageId: string): Promise<void> {
	await Bounty.updateOne({ guildId, targetId, status: "raiding" }, { $set: { "raid.messageId": messageId } }).exec();
}

/** Adds a raider and takes their stake in, in the one update that checks the raid is forming, has room, and that they are no poster or raider. */
export async function joinRaid(
	guildId: string,
	targetId: string,
	userId: string,
	stake: number,
	maxCrew: number,
	on?: Accepting,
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
			...on?.where,
		},
		{
			$push: { "raid.crew": { userId, stake, joinedAt: new Date() }, ...on?.$push },
			$inc: book.$inc,
			$set: book.$set,
		},
		{ ...LEAN, ...DURABLE },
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
): Promise<StoredBounty | null> {
	await refuseWhileLocked(guildId);
	// Moved over from the record as it is, never from a copy read before: somebody whose data was deleted since would be
	// back among the posters, and paid.
	return Bounty.findOneAndUpdate(
		{ guildId, targetId, status: "raiding" },
		[
			{
				$set: {
					status: "settling",
					pot: 0,
					posters: [],
					raid: {
						// One that is being refunded was called off already, and stays so.
						$mergeObjects: [
							"$raid",
							{
								outcome: { $ifNull: ["$raid.outcome", outcome] },
								odds,
								pot: "$pot",
								posters: { $ifNull: ["$posters", []] },
							},
						],
					},
					...(raidedAt !== null ? { lastRaidAt: raidedAt } : {}),
				},
			},
		],
		{ ...LEAN, updatePipeline: true },
	)
		.lean<StoredBounty>()
		.exec();
}

/**
 * Adds a won raid's loot and each raider's share in one update; false when somebody else finished it meanwhile, when a
 * refund has called it off (`REFUNDED`), or when nobody is left in the crew to share with.
 */
export async function addLoot(
	guildId: string,
	targetId: string,
	loot: number,
	share: number,
	on?: Accepting,
): Promise<boolean> {
	const book = heldAs({ "raid-loot-lost": loot });
	const result = await Bounty.updateOne(
		{
			guildId,
			targetId,
			status: "settling",
			"raid.outcome": "won",
			"raid.share": null,
			"raid.crew.0": { $exists: true },
			...on?.where,
		},
		{
			$inc: { "raid.pot": loot, ...book.$inc },
			$set: { "raid.share": share, ...book.$set },
			$push: { ...on?.$push },
		},
		DURABLE,
	).exec();
	return result.modifiedCount === 1;
}

interface BountyChange {
	$pull: Record<string, { userId: string }>;
	$inc?: Record<string, number>;
	$set?: object;
}

/**
 * Makes a change to a bounty that takes `note` off what it holds, and pays it. The payout is written on the bounty in the same
 * update, so from then on it arrives whatever happens; true only for the call that made the change.
 */
async function payFrom(where: object, note: OwedNote, change: BountyChange): Promise<boolean> {
	const { $set, ...rest } = change;
	const taken = await Bounty.findOneAndUpdate(
		where,
		{ ...rest, $push: { owed: note }, $set: { unwritten: true, ...$set } },
		{ ...LEAN, ...DURABLE, projection: { guildId: 1 } },
	)
		.lean<{ _id: unknown; guildId: string }>()
		.exec();
	if (taken === null) return false;
	await payOut(bountyHolder(taken), note);
	return true;
}

/**
 * What a refund of a raid sets in the update that takes the first payout off it: called off, so the pot goes back to its
 * posters. Only a won raid is shared out, and only one not shared out is refunded, so whichever comes first has the pot.
 */
const REFUNDED = { "raid.outcome": "calledOff" satisfies RaidOutcome } as const;

/** Calls off a won raid that was cut short before it was shared out, so no loot can reach it once its stakes go back. */
export async function callOffUnshared(guildId: string, targetId: string): Promise<boolean> {
	const ended = await Bounty.updateOne(
		{ guildId, targetId, status: "settling", "raid.outcome": "won", "raid.share": null },
		{ $set: REFUNDED },
		DURABLE,
	).exec();
	return ended.modifiedCount === 1;
}

/** Takes one raider off the raid and pays them their stake and `share` of the pot; true only for the call that did it. */
export async function payRaider(
	guildId: string,
	targetId: string,
	{ userId, stake }: BountyRaider,
	share = 0,
): Promise<boolean> {
	return payFrom(
		{ guildId, targetId, "raid.crew": { $elemMatch: { userId, stake } } },
		owing(userId, { "raid-stake-back": stake, "raid-won": share }),
		{ $pull: { "raid.crew": { userId } }, $inc: { "raid.pot": -share } },
	);
}

/** Takes one raider off a raid whose pot was not shared out and pays them their stake, which calls the raid off. */
async function refundRaider(guildId: string, targetId: string, { userId, stake }: BountyRaider): Promise<boolean> {
	return payFrom(
		{ guildId, targetId, "raid.crew": { $elemMatch: { userId, stake } }, "raid.share": null },
		owing(userId, { "raid-stake-back": stake }),
		{ $pull: { "raid.crew": { userId } }, $set: REFUNDED },
	);
}

/** Takes one raider off a raid that failed and pays their stake to its target; true only for the call that did it. */
export async function payDefender(
	guildId: string,
	targetId: string,
	{ userId, stake }: BountyRaider,
): Promise<boolean> {
	return payFrom(
		{ guildId, targetId, "raid.crew": { $elemMatch: { userId, stake } } },
		owing(targetId, { "raid-defended": stake }),
		{ $pull: { "raid.crew": { userId } } },
	);
}

/**
 * Takes one poster's money out of the raid's pot and pays them `back` of it; true only for the call that did it, and
 * never once the pot was shared out, which made it the crew's.
 */
export async function payRaidPoster(
	guildId: string,
	targetId: string,
	{ userId, amount }: BountyPoster,
	back: number,
): Promise<boolean> {
	const book = heldAs({ "bounty-fee": back - amount });
	return payFrom(
		{ guildId, targetId, "raid.posters": { $elemMatch: { userId, amount } }, "raid.share": null },
		owing(userId, { "bounty-back": back }),
		{ $pull: { "raid.posters": { userId } }, $inc: { "raid.pot": -amount, ...book.$inc }, $set: book.$set },
	);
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

async function payPoster(guildId: string, targetId: string, { userId, amount }: BountyPoster): Promise<boolean> {
	return payFrom(
		{ guildId, targetId, posters: { $elemMatch: { userId, amount } } },
		owing(userId, { "bounty-back": amount }),
		{ $pull: { posters: { userId } }, $inc: { pot: -amount } },
	);
}

const CLOSING_ROUNDS = 5;

/**
 * Nobody is left to pay. A raid being settled has the posters on it instead, and they are owed their money back until
 * the pot is shared out, from when it is the crew's.
 */
const NOBODY = {
	"raid.crew.0": { $exists: false },
	"posters.0": { $exists: false },
	$or: [{ "raid.posters.0": { $exists: false } }, { "raid.share": { $ne: null } }],
};

/**
 * Hands every held stake and every share of the pot back in full, then forgets the record. A payout that cannot arrive
 * yet stays on it with the target's name taken off, so it stops neither Delete my data nor the next bounty on them.
 */
async function refundAndDrop(guildId: string, targetId: string): Promise<void> {
	// Read again each round, so somebody who joined or paid in meanwhile gets theirs back too.
	for (let round = 0; round < CLOSING_ROUNDS; round += 1) {
		const record = await Bounty.findOne({ guildId, targetId }).lean<StoredBounty>().exec();
		if (record === null) return;
		// Delete my data still ends the bounty in a server whose economy is shut, where nobody can be paid.
		if (!(await economyLocked(guildId))) {
			// Once a won raid has its shares, the pot is the crew's, and some of it may be paid out already.
			const shared = record.raid?.share ?? null;
			for (const raider of record.raid?.crew ?? []) {
				if (shared === null) await refundRaider(guildId, targetId, raider);
				else await payRaider(guildId, targetId, raider, shared);
			}
			for (const poster of shared === null ? (record.raid?.posters ?? []) : []) {
				await payRaidPoster(guildId, targetId, poster, poster.amount);
			}
			for (const poster of record.posters) await payPoster(guildId, targetId, poster);
		} else {
			await Bounty.updateOne(
				{ guildId, targetId },
				rebooked(HELD.bounty, "held-closed", { pot: 0, posters: [], status: "open", raid: null }),
				{ updatePipeline: true },
			).exec();
		}
		await Bounty.updateOne(
			{ guildId, targetId, ...NOBODY },
			rebooked(HELD.bounty, "held-closed", {
				pot: 0,
				status: "open",
				raid: null,
				closing: true,
				targetId: `ended:${randomUUID()}`,
			}),
			{ updatePipeline: true, ...DURABLE },
		).exec();
		await writeHolding(bountyHolder({ _id: record._id, guildId }));
	}
	if ((await findBounty(guildId, targetId)) !== null) {
		throw new Error("A bounty could not be ended yet: money on it kept arriving.");
	}
}

/** Leaving a server hands every pot and stake back, since the economy records stay. */
export async function purgeBounties(guildId: string): Promise<void> {
	const running = { guildId, closing: { $exists: false } };
	for (const targetId of await Bounty.distinct("targetId", running).exec()) await refundAndDrop(guildId, targetId);
}

/** Delete my data ends every bounty on the person, giving the posters and any raiders their money back. */
export async function dropBountiesOn(userId: string): Promise<void> {
	for (const guildId of await Bounty.distinct("guildId", { targetId: userId }).exec())
		await refundAndDrop(guildId, userId);
}
