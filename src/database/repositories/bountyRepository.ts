import { isDuplicateKey } from "@database/duplicateKey.util";
import { Bounty, type BountyPoster, type BountyRecord, type RaidOutcome } from "@database/models/bounty.schema";
import { economyLocked, refuseWhileLocked } from "@database/repositories/economyLockRepository";
import { adjustWallet } from "@database/repositories/economyRepository";

const LEAN = { returnDocument: "after" as const, lean: true as const };

/** Adds to the pot on a member, one row per poster; null while a raid on them is forming or settling. */
export async function addToBounty(
	guildId: string,
	targetId: string,
	posterId: string,
	amount: number,
): Promise<BountyRecord | null> {
	for (let round = 0; round < 2; round += 1) {
		const topped = await Bounty.findOneAndUpdate(
			{ guildId, targetId, status: "open", "posters.userId": posterId },
			{ $inc: { pot: amount, "posters.$.amount": amount } },
			LEAN,
		)
			.lean<BountyRecord>()
			.exec();
		if (topped !== null) return topped;

		try {
			// A record already raiding matches nothing, so the upsert's insert meets the unique index and is refused.
			const added = await Bounty.findOneAndUpdate(
				{ guildId, targetId, status: "open", "posters.userId": { $ne: posterId } },
				{ $inc: { pot: amount }, $push: { posters: { userId: posterId, amount } } },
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

/** Starts a raid with its leader in the crew, only on an open pot not raided since `raidableBefore`, and never by a poster. */
export async function openRaid(
	guildId: string,
	targetId: string,
	raid: NewRaid,
	raidableBefore: Date,
): Promise<BountyRecord | null> {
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
		},
		LEAN,
	)
		.lean<BountyRecord>()
		.exec();
}

/** Puts a raid back as if it never started, for a leader whose stake could not be taken. */
export async function undoRaid(guildId: string, targetId: string, leaderId: string): Promise<void> {
	await Bounty.updateOne(
		{ guildId, targetId, status: "raiding", "raid.leaderId": leaderId, "raid.messageId": null },
		{ $set: { status: "open", raid: null } },
	).exec();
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
	return Bounty.findOneAndUpdate(
		{
			guildId,
			targetId,
			status: "raiding",
			"raid.crew.userId": { $ne: userId },
			"posters.userId": { $ne: userId },
			[`raid.crew.${String(maxCrew - 1)}`]: { $exists: false },
		},
		{ $push: { "raid.crew": { userId, stake, joinedAt: new Date() } } },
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

/** Takes one raider off the crew; true only for the call that did it, which is the one that may pay them. */
export async function takeRaider(guildId: string, targetId: string, userId: string): Promise<boolean> {
	const result = await Bounty.updateOne(
		{ guildId, targetId, "raid.crew.userId": userId },
		{ $pull: { "raid.crew": { userId } } },
	).exec();
	return result.modifiedCount === 1;
}

/** Takes one poster off the raid's list of those owed; true only for the call that did it. */
export async function takeRaidPoster(guildId: string, targetId: string, userId: string): Promise<boolean> {
	const result = await Bounty.updateOne(
		{ guildId, targetId, "raid.posters.userId": userId },
		{ $pull: { "raid.posters": { userId } } },
	).exec();
	return result.modifiedCount === 1;
}

/** Ends a settling raid; with `keepPot`, whatever the raid still holds goes back into the pot for the next one. */
export async function finishRaid(guildId: string, targetId: string, keepPot: boolean): Promise<void> {
	const settling = await Bounty.findOne({ guildId, targetId, status: "settling" }).lean<BountyRecord>().exec();
	if (settling === null) return;

	const posters: BountyPoster[] = keepPot ? (settling.raid?.posters ?? []) : [];
	await Bounty.updateOne(
		{ guildId, targetId, status: "settling" },
		{
			$set: {
				status: "open",
				raid: null,
				pot: posters.reduce((sum, poster) => sum + poster.amount, 0),
				posters,
			},
		},
	).exec();
}

/** Hands every held stake and every share of the pot back in full, then forgets the record. */
async function refundAndDrop(record: BountyRecord): Promise<void> {
	const { guildId, targetId } = record;
	// Delete my data still ends the bounty in a server whose economy is shut, where nobody can be paid.
	const pays = !(await economyLocked(guildId));
	for (const raider of record.raid?.crew ?? []) {
		if ((await takeRaider(guildId, targetId, raider.userId)) && pays) {
			await adjustWallet(guildId, raider.userId, raider.stake, "raid-stake-back");
		}
	}
	for (const poster of record.raid?.posters ?? []) {
		if ((await takeRaidPoster(guildId, targetId, poster.userId)) && pays) {
			await adjustWallet(guildId, poster.userId, poster.amount, "bounty-back");
		}
	}
	for (const poster of record.posters) {
		const taken = await Bounty.updateOne(
			{ guildId, targetId, "posters.userId": poster.userId },
			{ $pull: { posters: { userId: poster.userId } }, $inc: { pot: -poster.amount } },
		).exec();
		if (taken.modifiedCount === 1 && pays) await adjustWallet(guildId, poster.userId, poster.amount, "bounty-back");
	}
	await Bounty.deleteOne({ guildId, targetId }).exec();
}

/** Leaving a server hands every pot and stake back, since the economy records stay. */
export async function purgeBounties(guildId: string): Promise<void> {
	for (const record of await Bounty.find({ guildId }).lean<BountyRecord[]>().exec()) await refundAndDrop(record);
}

/** Delete my data ends every bounty on the person, giving the posters and any raiders their money back. */
export async function dropBountiesOn(userId: string): Promise<void> {
	for (const record of await Bounty.find({ targetId: userId }).lean<BountyRecord[]>().exec()) {
		await refundAndDrop(record);
	}
}
