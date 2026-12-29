import mongoose from "mongoose";
import { lockedGuilds } from "@database/repositories/economyLockRepository";
import { adjustWallet } from "@database/repositories/economyRepository";

/** What the removed casino left in the database: read by name, refunded once, and still reached by every purge. */

export const RETIRED_CASINO = ["casinohands", "casinosettings", "casinostats", "rouletterounds"] as const;

interface HeldHand {
	guildId?: unknown;
	userId?: unknown;
	staked?: unknown;
}

interface HeldRound {
	guildId?: unknown;
	players?: unknown;
}

const coins = (value: unknown): number =>
	typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
const text = (value: unknown): string | null => (typeof value === "string" && value.length > 0 ? value : null);

function collection(name: (typeof RETIRED_CASINO)[number]): mongoose.mongo.Collection | null {
	return mongoose.connection.db?.collection(name) ?? null;
}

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

export interface CasinoRefunds {
	hands: number;
	rounds: number;
	coins: number;
}

/** Hands back every stake an unfinished hand or round still held, each claimed first so a second run pays nothing. */
export async function refundRetiredCasino(): Promise<CasinoRefunds> {
	const refunds: CasinoRefunds = { hands: 0, rounds: 0, coins: 0 };
	// Claimed before it is paid, so a server whose economy is shut keeps its stakes for the next start.
	const open = { guildId: { $nin: await lockedGuilds() } };
	const hands = collection("casinohands");
	const rounds = collection("rouletterounds");

	if (hands !== null) {
		for (;;) {
			const hand = (await hands.findOneAndDelete(open)) as HeldHand | null;
			if (hand === null) break;
			const guildId = text(hand.guildId);
			const userId = text(hand.userId);
			const staked = coins(hand.staked);
			refunds.hands += 1;
			if (guildId === null || userId === null || staked === 0) continue;
			await adjustWallet(guildId, userId, staked, "casino-refund");
			refunds.coins += staked;
		}
	}

	if (rounds !== null) {
		for (;;) {
			const round = (await rounds.findOneAndUpdate(
				{ ...open, status: { $in: ["betting", "spinning"] } },
				{ $set: { status: "settled", pocket: null } },
			)) as HeldRound | null;
			if (round === null) break;
			refunds.rounds += 1;
			const guildId = text(round.guildId);
			if (guildId === null) continue;
			for (const [userId, staked] of stakesOnTable(round.players)) {
				await adjustWallet(guildId, userId, staked, "casino-refund");
				refunds.coins += staked;
			}
		}
	}

	return refunds;
}

/** What leaving a server forgets, now that no model exists to do it. */
export async function purgeRetiredCasino(guildId: string): Promise<void> {
	const db = mongoose.connection.db;
	if (db === undefined) return;
	await Promise.all(RETIRED_CASINO.map(async (name) => db.collection(name).deleteMany({ guildId })));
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
