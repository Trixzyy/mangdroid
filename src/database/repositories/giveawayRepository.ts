import { type QueryFilter, type Types } from "mongoose";
import { isDuplicateKey } from "@database/duplicateKey.util";
import { type EntryHeld, Giveaway, GiveawayEntry, type GiveawayRecord } from "@database/models/giveaway.schema";
import { LegacyGiveaway, type LegacyGiveawayRecord } from "@database/models/legacyGiveaway.schema";
import { recordIn } from "@database/recordFilter.util";

export type StoredGiveaway = Required<Omit<GiveawayRecord, "createdAt" | "updatedAt">> & { id: string };

type Lean = GiveawayRecord & { _id: Types.ObjectId };

function toGiveaway(row: Lean): StoredGiveaway {
	return {
		id: row._id.toString(),
		guildId: row.guildId,
		channelId: row.channelId,
		messageId: row.messageId,
		prize: row.prize,
		description: row.description,
		winnerCount: row.winnerCount,
		hostedBy: row.hostedBy,
		status: row.status,
		startAt: row.startAt,
		endAt: row.endAt,
		durationMs: row.durationMs,
		claimedUntil: row.claimedUntil,
		entryCount: row.entryCount,
		winnerIds: row.winnerIds,
		drawnIds: row.drawnIds,
		endedAt: row.endedAt,
		announcePending: row.announcePending,
		countsReactions: row.countsReactions,
		embedPost: row.embedPost,
		gift: row.gift ?? null,
		prizeDueIds: row.prizeDueIds ?? [],
		prizeWaitingIds: row.prizeWaitingIds ?? [],
		requirements: row.requirements ?? [],
		anyRequirement: row.anyRequirement ?? false,
	};
}

async function changed(filter: QueryFilter<GiveawayRecord>, set: Partial<GiveawayRecord>) {
	const row = await Giveaway.findOneAndUpdate(filter, { $set: set }, { returnDocument: "after" }).lean<Lean>().exec();
	return row === null ? null : toGiveaway(row);
}

const unclaimed = (now: Date): QueryFilter<GiveawayRecord> => ({
	$or: [{ claimedUntil: null }, { claimedUntil: { $lte: now } }],
});

export async function createGiveaway(
	fields: Pick<
		GiveawayRecord,
		| "guildId"
		| "channelId"
		| "prize"
		| "description"
		| "winnerCount"
		| "hostedBy"
		| "startAt"
		| "durationMs"
		| "claimedUntil"
		| "gift"
		| "requirements"
		| "anyRequirement"
	>,
	status: "scheduled" | "draft" = "scheduled",
): Promise<StoredGiveaway> {
	const row = await Giveaway.create({ ...fields, status });
	return toGiveaway(row.toObject<Lean>());
}

export async function countOpenGiveaways(guildId: string): Promise<number> {
	return Giveaway.countDocuments({ guildId, status: { $in: ["draft", "scheduled", "running", "failed"] } }).exec();
}

export async function findGiveaway(guildId: string, id: string): Promise<StoredGiveaway | null> {
	const filter = recordIn(guildId, id);
	if (filter === null) return null;

	const row = await Giveaway.findOne(filter).lean<Lean>().exec();
	return row === null ? null : toGiveaway(row);
}

export async function findGiveawayByMessage(guildId: string, messageId: string): Promise<StoredGiveaway | null> {
	const row = await Giveaway.findOne({ guildId, messageId }).lean<Lean>().exec();
	return row === null ? null : toGiveaway(row);
}

/** Everything not finished, however old, then the newest `ended` finished ones. */
export async function listGuildGiveaways(guildId: string, ended: number): Promise<StoredGiveaway[]> {
	const [open, finished] = await Promise.all([
		Giveaway.find({ guildId, status: { $ne: "ended" } })
			.sort({ startAt: -1 })
			.lean<Lean[]>()
			.exec(),
		Giveaway.find({ guildId, status: "ended" }).sort({ startAt: -1 }).limit(ended).lean<Lean[]>().exec(),
	]);
	return [...open, ...finished].map(toGiveaway);
}

/** Every running giveaway in every server. */
export async function listRunningGiveaways(): Promise<StoredGiveaway[]> {
	return (await Giveaway.find({ status: "running" }).lean<Lean[]>().exec()).map(toGiveaway);
}

/** Takes one that is due to be posted, drawn or announced, or that owes a winner their prize, and that nobody is working on; `id` asks for that one alone. */
export async function claimDueGiveaway(now: Date, leaseMs: number, id?: string): Promise<StoredGiveaway | null> {
	return changed(
		{
			...(id === undefined ? {} : { _id: id }),
			$and: [
				unclaimed(now),
				{
					$or: [
						{ status: "scheduled", startAt: { $lte: now } },
						{ status: "running", endAt: { $lte: now } },
						{ announcePending: true },
						{ prizeDueIds: { $gt: "" } },
					],
				},
			],
		},
		{ claimedUntil: new Date(now.getTime() + leaseMs) },
	);
}

/** Matches only while the claim is still this one, so whoever took over after it ran out is never overwritten. */
const held = (claimed: StoredGiveaway): QueryFilter<GiveawayRecord> => ({
	_id: claimed.id,
	guildId: claimed.guildId,
	claimedUntil: claimed.claimedUntil,
});

/** Null when it was deleted while it was being posted. */
export async function markPosted(
	claimed: StoredGiveaway,
	posted: { messageId: string; startAt: Date; endAt: Date },
): Promise<StoredGiveaway | null> {
	return changed({ ...held(claimed), status: "scheduled" }, { ...posted, status: "running", claimedUntil: null });
}

export async function markUnpostable(claimed: StoredGiveaway): Promise<StoredGiveaway | null> {
	return changed({ ...held(claimed), status: "scheduled" }, { status: "failed", claimedUntil: null });
}

/** Stores the winners once: null when somebody else already has, or the giveaway is gone. The claim is kept to announce. */
export async function recordWinners(
	claimed: StoredGiveaway,
	drawn: { winnerIds: string[]; entryCount: number; endedAt: Date },
): Promise<StoredGiveaway | null> {
	return changed(
		{ ...held(claimed), status: "running" },
		{
			...drawn,
			drawnIds: drawn.winnerIds,
			status: "ended",
			announcePending: true,
			countsReactions: false,
			...(claimed.gift === null ? {} : { prizeDueIds: drawn.winnerIds }),
		},
	);
}

export async function markPostRedrawn(guildId: string, id: string): Promise<void> {
	await changed({ _id: id, guildId }, { embedPost: false });
}

/** Lets go of it, until `retryAt` when a prize is still to be handed over. */
export async function markAnnounced(claimed: StoredGiveaway, retryAt: Date | null = null): Promise<void> {
	await changed(held(claimed), { announcePending: false, claimedUntil: retryAt });
}

/** Whether a prize is still owed to somebody, asked right before it is handed over. */
export async function isPrizeDue(giveaway: StoredGiveaway, userId: string): Promise<boolean> {
	const owed = { _id: giveaway.id, guildId: giveaway.guildId, prizeDueIds: userId };
	return (await Giveaway.exists(owed).exec()) !== null;
}

/** Notes that a prize has arrived, or that it waits for its winner to choose. */
export async function settlePrize(giveaway: StoredGiveaway, userId: string, waits: boolean): Promise<void> {
	await Giveaway.updateOne(
		{ _id: giveaway.id, guildId: giveaway.guildId, prizeDueIds: userId },
		{ $pull: { prizeDueIds: userId }, ...(waits ? { $addToSet: { prizeWaitingIds: userId } } : {}) },
	).exec();
}

export async function clearWaitingPrize(giveaway: StoredGiveaway, userId: string): Promise<void> {
	await Giveaway.updateOne(
		{ _id: giveaway.id, guildId: giveaway.guildId },
		{ $pull: { prizeWaitingIds: userId } },
	).exec();
}

/** Changes one still running; null once its time is up, which is the instant the draw may take it. */
export async function changeRunning(
	guildId: string,
	id: string,
	changes: Partial<
		Pick<GiveawayRecord, "prize" | "description" | "winnerCount" | "endAt" | "requirements" | "anyRequirement">
	>,
	now: Date,
): Promise<StoredGiveaway | null> {
	const filter = recordIn(guildId, id);
	return filter === null ? null : changed({ ...filter, status: "running", endAt: { $gt: now } }, changes);
}

/** Changes one that has not started; null while it is being posted or once it has been. */
export async function changeScheduled(
	guildId: string,
	id: string,
	changes: Partial<
		Pick<
			GiveawayRecord,
			| "prize"
			| "description"
			| "winnerCount"
			| "startAt"
			| "durationMs"
			| "channelId"
			| "status"
			| "claimedUntil"
			| "requirements"
			| "anyRequirement"
		>
	>,
	now: Date,
): Promise<StoredGiveaway | null> {
	const filter = recordIn(guildId, id);
	if (filter === null) return null;
	return changed({ ...filter, status: { $in: ["draft", "scheduled", "failed"] }, ...unclaimed(now) }, changes);
}

/**
 * Null when the winners changed since `before` was read, so two rerolls at once cannot both count. Whoever lost their
 * place loses a prize that had not reached them, and the new winners are owed one, worked out from the record itself.
 */
export async function replaceWinners(
	before: StoredGiveaway,
	next: { winnerIds: string[]; drawnIds: string[]; entryCount: number },
): Promise<StoredGiveaway | null> {
	const dropped = before.winnerIds.filter((id) => !next.winnerIds.includes(id));
	const fresh = next.winnerIds.filter((id) => !before.winnerIds.includes(id));
	const without = (list: string): object => ({ $setDifference: [{ $ifNull: [list, []] }, dropped] });
	const row = await Giveaway.findOneAndUpdate(
		{
			_id: before.id,
			guildId: before.guildId,
			status: "ended",
			winnerIds: before.winnerIds,
			drawnIds: before.drawnIds,
		},
		[
			{
				$set: {
					...next,
					countsReactions: false,
					...(before.gift === null
						? {}
						: {
								prizeDueIds: { $setUnion: [without("$prizeDueIds"), fresh] },
								prizeWaitingIds: without("$prizeWaitingIds"),
							}),
				},
			},
		],
		{ returnDocument: "after", updatePipeline: true },
	)
		.lean<Lean>()
		.exec();
	return row === null ? null : toGiveaway(row);
}

export async function removeGiveaway(guildId: string, id: string): Promise<StoredGiveaway | null> {
	const filter = recordIn(guildId, id);
	if (filter === null) return null;

	const row = await Giveaway.findOneAndDelete(filter).lean<Lean>().exec();
	if (row === null) return null;
	await GiveawayEntry.deleteMany({ giveawayId: id }).exec();
	return toGiveaway(row);
}

/** False when they had already entered, which the unique index decides however fast they press. */
export async function addGiveawayEntry(
	giveaway: Pick<StoredGiveaway, "id" | "guildId">,
	userId: string,
	held: EntryHeld | null = null,
): Promise<boolean> {
	try {
		await GiveawayEntry.create({
			giveawayId: giveaway.id,
			guildId: giveaway.guildId,
			userId,
			enteredAt: new Date(),
			...(held === null ? {} : { held }),
		});
		return true;
	} catch (error) {
		if (isDuplicateKey(error)) return false;
		throw error;
	}
}

/** Adds whoever is not already in. */
export async function addGiveawayEntries(
	giveaway: Pick<StoredGiveaway, "id" | "guildId">,
	userIds: readonly string[],
): Promise<void> {
	if (userIds.length === 0) return;
	const enteredAt = new Date();
	await GiveawayEntry.bulkWrite(
		userIds.map((userId) => ({
			updateOne: {
				filter: { giveawayId: giveaway.id, userId },
				update: { $setOnInsert: { guildId: giveaway.guildId, enteredAt, expiresAt: null } },
				upsert: true,
			},
		})),
		{ ordered: false },
	);
}

export async function removeGiveawayEntry(giveawayId: string, userId: string): Promise<boolean> {
	return (await GiveawayEntry.deleteOne({ giveawayId, userId }).exec()).deletedCount > 0;
}

export async function hasEntered(giveawayId: string, userId: string): Promise<boolean> {
	return (await GiveawayEntry.exists({ giveawayId, userId }).exec()) !== null;
}

/** What each entrant is held to at the draw; nobody is listed who is held to nothing. */
export async function listHeld(giveawayId: string): Promise<Map<string, EntryHeld>> {
	const rows = await GiveawayEntry.find({ giveawayId, held: { $exists: true } }, { userId: 1, held: 1, _id: 0 })
		.lean<{ userId: string; held: EntryHeld }[]>()
		.exec();
	return new Map(rows.map((row) => [row.userId, row.held]));
}

/** When somebody last won another giveaway in this server, or null when they have not since `since`. */
export async function lastWinOf(guildId: string, userId: string, since: Date, except: string): Promise<Date | null> {
	const row = await Giveaway.findOne(
		{ guildId, status: "ended", winnerIds: userId, endedAt: { $gt: since }, _id: { $ne: except } },
		{ endedAt: 1, _id: 0 },
	)
		.sort({ endedAt: -1 })
		.lean<{ endedAt: Date }>()
		.exec();
	return row?.endedAt ?? null;
}

export async function countEntries(giveawayId: string): Promise<number> {
	return GiveawayEntry.countDocuments({ giveawayId }).exec();
}

export async function countEntriesOf(giveawayIds: readonly string[]): Promise<Map<string, number>> {
	if (giveawayIds.length === 0) return new Map();
	const rows = await GiveawayEntry.aggregate<{ _id: string; count: number }>([
		{ $match: { giveawayId: { $in: [...giveawayIds] } } },
		{ $group: { _id: "$giveawayId", count: { $sum: 1 } } },
	]).exec();
	return new Map(rows.map((row) => [row._id, row.count]));
}

export async function listEntrants(giveawayId: string): Promise<string[]> {
	const rows = await GiveawayEntry.find({ giveawayId }, { userId: 1, _id: 0 }).lean<{ userId: string }[]>().exec();
	return rows.map((row) => row.userId);
}

export async function expireEntries(giveawayId: string, at: Date): Promise<void> {
	await GiveawayEntry.updateMany({ giveawayId }, { $set: { expiresAt: at } }).exec();
}

/** The ones kept by the library that ran giveaways before, still to be carried over. */
export async function listLegacyGiveaways(): Promise<LegacyGiveawayRecord[]> {
	return LegacyGiveaway.find({ carriedOverAt: null }).lean<LegacyGiveawayRecord[]>().exec();
}

/** Makes the new record before marking the old one, so a crash between the two carries it over once and not never. */
export async function carryOverGiveaway(old: LegacyGiveawayRecord): Promise<void> {
	const winnerIds = old.winnerIds ?? [];
	try {
		await Giveaway.create({
			guildId: old.guildId,
			channelId: old.channelId,
			messageId: old.messageId,
			prize: old.prize,
			winnerCount: old.winnerCount,
			hostedBy: /^<@!?(\d{17,20})>$/.exec(old.hostedBy ?? "")?.[1] ?? null,
			status: old.ended ? "ended" : "running",
			startAt: new Date(old.startAt),
			endAt: new Date(old.endAt),
			durationMs: Math.max(0, old.endAt - old.startAt),
			winnerIds,
			drawnIds: winnerIds,
			endedAt: old.ended ? new Date(old.endAt) : null,
			countsReactions: true,
			embedPost: true,
		});
	} catch (error) {
		if (!isDuplicateKey(error)) throw error;
	}
	await LegacyGiveaway.updateOne({ messageId: old.messageId }, { $set: { carriedOverAt: new Date() } }).exec();
}
