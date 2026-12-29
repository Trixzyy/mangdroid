import mongoose from "mongoose";
import { DURABLE, owing } from "@database/economyBook.util";
import { type OwedNote } from "@database/models/moneyBook.schema";
import { CasinoHand, type CasinoRefund, CasinoRound } from "@database/models/retiredCasino.schema";
import { casinoHolder } from "@database/repositories/economyDayRepository";
import { lockedGuilds } from "@database/repositories/economyLockRepository";
import { writeHolding } from "@database/repositories/moneyRepository";

/** What the removed casino left in the database: read by name, refunded once, and still reached by every purge. */

export const RETIRED_CASINO = ["casinohands", "casinosettings", "casinostats", "rouletterounds"] as const;

interface HeldHand {
	_id: unknown;
	guildId?: unknown;
	userId?: unknown;
	staked?: unknown;
}

interface HeldRound {
	_id: unknown;
	guildId?: unknown;
	players?: unknown;
}

const coins = (value: unknown): number =>
	typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
const text = (value: unknown): string | null => (typeof value === "string" && value.length > 0 ? value : null);

/** Each player's stake still on an open roulette table, summed from the round as stored. */
export function stakesOnTable(players: unknown): Map<string, number> {
	const owed = new Map<string, number>();
	if (players === null || typeof players !== "object") return owed;
	for (const [userId, seat] of Object.entries(players as Record<string, unknown>)) {
		const bets = seat !== null && typeof seat === "object" ? (seat as { bets?: unknown }).bets : undefined;
		const total = Array.isArray(bets)
			? bets.reduce<number>((sum, bet: unknown) => sum + coins((bet as { amount?: unknown } | null)?.amount), 0)
			: 0;
		if (total > 0) owed.set(userId, total);
	}
	return owed;
}

/** Only the refunds of whoever still has a seat, which deleting somebody's data takes away. */
const seated = (owed: readonly OwedNote[]): object => ({
	$filter: {
		input: { $literal: owed },
		as: "note",
		cond: {
			$in: ["$$note.toId", { $map: { input: { $objectToArray: "$players" }, as: "seat", in: "$$seat.k" } }],
		},
	},
});

export interface CasinoRefunds {
	hands: number;
	rounds: number;
	coins: number;
}

/**
 * Hands back every stake an unfinished hand or round still held. Each is turned into a payout written on the hand or the
 * round itself, in the update that ends it, so a second run pays nothing and a run cut short is finished by the writer.
 */
export async function refundRetiredCasino(): Promise<CasinoRefunds> {
	const refunds: CasinoRefunds = { hands: 0, rounds: 0, coins: 0 };
	// A server whose economy is shut keeps its stakes for the next start.
	const open = { guildId: { $nin: await lockedGuilds() } };

	const hands = await CasinoHand.find({ ...open, refunding: { $exists: false } })
		.lean<HeldHand[]>()
		.exec();
	for (const { _id, ...hand } of hands) {
		const guildId = text(hand.guildId);
		const userId = text(hand.userId);
		const staked = coins(hand.staked);
		if (guildId === null || userId === null || staked === 0) {
			refunds.hands += (await CasinoHand.deleteOne({ _id }).exec()).deletedCount;
			continue;
		}
		const ended = await CasinoHand.updateOne(
			{ _id, refunding: { $exists: false } },
			{ $set: { refunding: true, unwritten: true, owed: [owing(userId, { "casino-refund": staked })] } },
			DURABLE,
		).exec();
		if (ended.modifiedCount === 0) continue;
		await writeHolding(casinoHolder(CasinoHand, { _id, guildId }));
		refunds.hands += 1;
		refunds.coins += staked;
	}

	const unfinished = { status: { $in: ["betting", "spinning"] } };
	const rounds = await CasinoRound.find({ ...open, ...unfinished })
		.lean<HeldRound[]>()
		.exec();
	for (const { _id, ...round } of rounds) {
		const guildId = text(round.guildId);
		const stakes = guildId === null ? [] : [...stakesOnTable(round.players)];
		const owed = stakes.map(([userId, staked]) => owing(userId, { "casino-refund": staked }));
		const ended = await CasinoRound.findOneAndUpdate(
			{ _id, ...unfinished },
			[
				{
					$set: {
						status: "settled",
						pocket: null,
						...(owed.length === 0 ? {} : { owed: seated(owed), unwritten: true }),
					},
				},
			],
			{ ...DURABLE, updatePipeline: true, returnDocument: "after", projection: { owed: 1 } },
		)
			.lean<Pick<CasinoRefund, "owed">>()
			.exec();
		if (ended === null) continue;
		if (guildId !== null && owed.length > 0) await writeHolding(casinoHolder(CasinoRound, { _id, guildId }));
		refunds.rounds += 1;
		const written = new Set(ended.owed?.map(({ toId }) => toId));
		refunds.coins += stakes.reduce((sum, [userId, staked]) => sum + (written.has(userId) ? staked : 0), 0);
	}

	return refunds;
}

/** What leaving a server forgets, apart from a refund that is still on its way. */
export async function purgeRetiredCasino(guildId: string): Promise<void> {
	const db = mongoose.connection.db;
	if (db === undefined) return;
	await Promise.all(
		RETIRED_CASINO.map(async (name) => db.collection(name).deleteMany({ guildId, "owed.0": { $exists: false } })),
	);
}

/** Delete my data's share of the removed casino: their hands and stats, their seats, and their name on a table. */
export async function eraseRetiredCasino(userId: string, gone: string, name: string): Promise<void> {
	const db = mongoose.connection.db;
	if (db === undefined) return;
	await Promise.all([
		db.collection("casinohands").deleteMany({ userId }),
		db.collection("casinostats").deleteMany({ userId }),
		db.collection("casinosettings").updateMany({ updatedBy: userId }, { $set: { updatedBy: null } }),
		db.collection("rouletterounds").updateMany({ hostId: userId }, { $set: { hostId: gone, hostName: name } }),
		db
			.collection("rouletterounds")
			.updateMany({ [`players.${userId}`]: { $exists: true } }, { $unset: { [`players.${userId}`]: 1 } }),
	]);
}
