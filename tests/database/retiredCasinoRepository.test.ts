import mongoose from "mongoose";
import { describeWithMongo } from "../helpers/mongo";
import { Economy } from "@database/models/economy.schema";
import {
	eraseRetiredCasino,
	purgeRetiredCasino,
	RETIRED_CASINO,
	refundRetiredCasino,
	stakesOnTable,
} from "@database/repositories/retiredCasinoRepository";

const GUILD = "900000000000000001";
const OTHER_GUILD = "900000000000000002";
const SAM = "100000000000000001";
const KIT = "100000000000000002";

describe("stakesOnTable", () => {
	it("sums each player's bets, and leaves out a player with nothing down", () => {
		const owed = stakesOnTable({
			[SAM]: { name: "sam", bets: [{ amount: 100 }, { amount: 250 }] },
			[KIT]: { name: "kit", bets: [] },
		});

		expect([...owed]).toEqual([[SAM, 350]]);
	});

	/** The rows are read with no schema, so whatever is stored must never become a negative or broken refund. */
	it("ignores anything that is not a positive amount", () => {
		const owed = stakesOnTable({
			[SAM]: { bets: [{ amount: -50 }, { amount: "10" }, { amount: Number.NaN }, null, { amount: 20 }] },
			[KIT]: "not a seat",
		});

		expect([...owed]).toEqual([[SAM, 20]]);
		expect(stakesOnTable(null).size).toBe(0);
		expect(stakesOnTable("players").size).toBe(0);
	});
});

const raw = (name: (typeof RETIRED_CASINO)[number]): mongoose.Collection => mongoose.connection.collection(name);
const walletOf = async (userId: string, guildId = GUILD): Promise<unknown> =>
	(await Economy.collection.findOne({ guildId, userId }))?.["wallet"];

describeWithMongo("the removed casino's collections", () => {
	// These collections have no model, so the shared harness does not empty them between suites.
	const emptyAll = async (): Promise<void> => {
		await Promise.all(RETIRED_CASINO.map(async (name) => raw(name).deleteMany({})));
	};
	beforeEach(emptyAll);
	afterEach(emptyAll);

	/** A stake left the wallet the moment it was bet, so a casino taken away mid-hand must hand it back exactly once. */
	it("refunds every open hand and table once, and leaves a settled table alone", async () => {
		await Economy.collection.insertMany([
			{ guildId: GUILD, userId: SAM, wallet: 1_000, bank: 0 },
			{ guildId: GUILD, userId: KIT, wallet: 0, bank: 0 },
		]);
		await raw("casinohands").insertMany([
			{ guildId: GUILD, userId: SAM, game: "blackjack", staked: 400 },
			{ guildId: GUILD, userId: KIT, game: "hilo", staked: 0 },
		]);
		await raw("rouletterounds").insertMany([
			{ guildId: GUILD, status: "betting", players: { [KIT]: { bets: [{ amount: 50 }, { amount: 75 }] } } },
			{ guildId: GUILD, status: "settled", players: { [KIT]: { bets: [{ amount: 9_999 }] } } },
		]);

		expect(await refundRetiredCasino()).toEqual({ hands: 2, rounds: 1, coins: 525 });
		expect(await refundRetiredCasino()).toEqual({ hands: 0, rounds: 0, coins: 0 });

		expect(await walletOf(SAM)).toBe(1_400);
		expect(await walletOf(KIT)).toBe(125);
		expect(await raw("casinohands").countDocuments()).toBe(0);
		expect(await raw("rouletterounds").countDocuments({ status: "settled" })).toBe(2);
	});

	it("forgets one server's records when the bot leaves it", async () => {
		await Promise.all(
			RETIRED_CASINO.map(async (name) => raw(name).insertMany([{ guildId: GUILD }, { guildId: OTHER_GUILD }])),
		);

		await purgeRetiredCasino(GUILD);

		const left = await Promise.all(RETIRED_CASINO.map(async (name) => raw(name).countDocuments({})));
		expect(left).toEqual(RETIRED_CASINO.map(() => 1));
	});

	it("takes a person out of what the casino kept, and their name off a table they hosted", async () => {
		await raw("casinohands").insertOne({ guildId: GUILD, userId: SAM, staked: 10 });
		await raw("casinostats").insertOne({ guildId: GUILD, userId: SAM, plays: 3 });
		await raw("casinosettings").insertOne({ guildId: GUILD, updatedBy: SAM });
		await raw("rouletterounds").insertOne({
			guildId: GUILD,
			hostId: SAM,
			hostName: "sam",
			players: { [SAM]: { bets: [] }, [KIT]: { bets: [] } },
		});

		await eraseRetiredCasino(SAM, "0", "Deleted user");

		expect(await raw("casinohands").countDocuments({ userId: SAM })).toBe(0);
		expect(await raw("casinostats").countDocuments({ userId: SAM })).toBe(0);
		expect(await raw("casinosettings").findOne({ guildId: GUILD })).toMatchObject({ updatedBy: null });
		const round = await raw("rouletterounds").findOne({ guildId: GUILD });
		expect(round).toMatchObject({ hostId: "0", hostName: "Deleted user" });
		expect(Object.keys((round?.["players"] ?? {}) as object)).toEqual([KIT]);
	});
});
