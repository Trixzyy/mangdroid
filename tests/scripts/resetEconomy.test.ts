import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import mongoose from "mongoose";
import { planLines, readRequest, reset, titles, undo } from "../../scripts/resetEconomy";
import { setAccount } from "../helpers/economyAccount";
import { CHANNEL, fakeDiscord, GUILD, HOST, people } from "../helpers/giveaways";
import { gapsIn, NO_GAPS } from "../helpers/moneyRecord";
import { describeWithMongo } from "../helpers/mongo";
import { DAY_MS } from "@config/constants";
import { moneyDay } from "@database/economyBook.util";
import { Economy } from "@database/models/economy.schema";
import { MoneyDay } from "@database/models/economyDay.schema";
import { EconomyLock } from "@database/models/economyLock.schema";
import { EconomyOpeningEntry } from "@database/models/economyOpening.schema";
import { Lottery } from "@database/models/lottery.schema";
import { ServerGoalEntry } from "@database/models/serverGoal.schema";
import { TuningConfig } from "@database/models/tuning.schema";
import { lockEconomy } from "@database/repositories/economyLockRepository";
import { openingTitlesFor } from "@database/repositories/economyOpeningRepository";
import {
	adjustWallet,
	closeAccount,
	findAccount,
	getOrCreateAccount,
	lookAtAccount,
} from "@database/repositories/economyRepository";
import {
	deleteEconomy,
	fingerprintElsewhere,
	planReset,
	SAVED_COLLECTIONS,
	unbookedIn,
} from "@database/repositories/economyResetRepository";
import * as steps from "@database/repositories/economyResetRepository";
import { closeMoneyDay, compareReading, readWealth } from "@database/repositories/economySnapshotRepository";
import { endGiveaway, startGiveaway } from "@lib/giveaways/giveawayActions.util";
import { enterGiveaway } from "@lib/giveaways/giveawayEntries.util";

let mockFolder = "";
jest.mock("../../scripts/database/tools", () => ({
	backupFolder: () => mockFolder,
	stamp: () => "2027-01-01-00-00-00",
}));
jest.mock("@database/repositories/economyResetRepository", () => ({
	__esModule: true,
	...jest.requireActual<object>("@database/repositories/economyResetRepository"),
}));

const [ANN = ""] = people(1);
const HERE = "100000000000000001";
const OTHER = "100000000000000002";
const [ALICE, BOB, CAROL] = ["200000000000000001", "200000000000000002", "200000000000000003"] as const;

/** The economy's own records that outlive a reset: the lock itself, and the days and hourly totals, which name nobody. */
const KEPT = ["economyactivitydays", "economylocks", "economymoneydays", "economypulses"];

describe("what a reset is asked for", () => {
	it("needs the server's whole ID, and only looks unless told to run", () => {
		expect(() => readRequest([])).toThrow("Which server?");
		expect(() => readRequest(["--server", "all"])).toThrow("Which server?");
		expect(() => readRequest(["--server", "--run"])).toThrow("Which server?");
		expect(readRequest(["--server", HERE]).action).toBe("dry run");
		expect(readRequest(["--server", HERE, "--run"]).action).toBe("run");
	});

	it("needs a file to undo, and does not take two actions", () => {
		expect(() => readRequest(["--server", HERE, "--undo"])).toThrow("Undo which reset?");
		expect(() => readRequest(["--server", HERE, "--run", "--undo", "a.jsonl"])).toThrow("Choose one");
		expect(readRequest(["--server", HERE, "--undo", "a.jsonl"])).toMatchObject({ action: "undo", file: "a.jsonl" });
		expect(() => readRequest(["--server", HERE, "--titles"])).toThrow("Titles from which reset?");
		expect(() => readRequest(["--server", HERE, "--run", "--titles", "a.jsonl"])).toThrow("Choose one");
		expect(readRequest(["--server", HERE, "--titles", "a.jsonl"])).toMatchObject({ action: "titles", file: "a.jsonl" });
	});
});

describeWithMongo("resetting one server's economy", () => {
	async function fill(guildId: string): Promise<void> {
		for (const id of [ALICE, BOB]) {
			await getOrCreateAccount(guildId, id);
			await adjustWallet(guildId, id, 5_000, "shift");
		}
		await setAccount(guildId, ALICE, { prestige: 2, job: "Doctor" });
		await getOrCreateAccount(guildId, CAROL);
		await closeAccount((await findAccount(guildId, CAROL))!);
		await ServerGoalEntry.collection.insertOne({ guildId, week: "2026-W53", trips: 7 });
		await TuningConfig.create({ guildId, payRate: 2 });
		await Lottery.create({
			guildId,
			entryFee: 100,
			prizePool: 5_300,
			basePrizePool: 5_000,
			nextDrawTime: new Date(Date.now() + DAY_MS),
			announcementChannelId: "1",
			createdBy: ALICE,
			lastModifiedBy: ALICE,
			entries: [{ userId: ALICE, userTag: "alice", tickets: 3, enteredAt: new Date() }],
		});
		// Yesterday was counted, so whatever is off from here on would show.
		const day = moneyDay(Date.now() - DAY_MS);
		await closeMoneyDay(guildId, day, await compareReading(guildId, day, await readWealth(guildId, day)));
	}

	const everything = async (guildId: string) =>
		Object.fromEntries(
			await Promise.all(
				SAVED_COLLECTIONS.map(async (name) => [
					name,
					await mongoose.connection.db!.collection(name).find({ guildId }).sort({ _id: 1 }).toArray(),
				]),
			),
		) as Record<string, Record<string, unknown>[]>;

	beforeEach(async () => {
		jest.spyOn(process.stdout, "write").mockImplementation(() => true);
		mockFolder = mkdtempSync(join(tmpdir(), "economy-reset-"));
		for (const name of ["casinostats", "casinosettings"]) {
			await mongoose.connection.db!.collection(name).deleteMany({});
		}
		await fill(HERE);
		await fill(OTHER);
	});
	afterEach(() => {
		jest.restoreAllMocks();
		rmSync(mockFolder, { recursive: true, force: true });
	});

	const FILE = `economy-${HERE}-2027-01-01-00-00-00.jsonl`;
	const nothingUnbooked = { liquid: 0, held: 0, property: 0 };

	async function expectFresh(others: string): Promise<void> {
		const { counts, lottery, wealth } = await planReset(HERE);
		expect(counts.filter(({ here }) => here > 0).map(({ name }) => name)).toEqual(["lotteries", "economyopenings"]);
		expect(lottery).toEqual({ pool: 5_000, base: 5_000, entries: 0 });
		expect(wealth).toEqual({ liquid: 0, held: 5_000, property: 0 });
		expect(await fingerprintElsewhere(HERE)).toBe(others);
		expect(await TuningConfig.countDocuments({ guildId: HERE })).toBe(1);
		expect(await Lottery.findOne({ guildId: HERE }).lean()).toMatchObject({
			entryFee: 100,
			announcementChannelId: "1",
		});
		expect(await EconomyLock.countDocuments()).toBe(0);
		expect(await unbookedIn(HERE)).toEqual(nothingUnbooked);
	}

	it("leaves a running prize giveaway alone, and it then pays into the new economy, once", async () => {
		const discord = fakeDiscord();
		const gift = { kind: "pet", id: "phoenix", amount: 1 } as const;
		await getOrCreateAccount(GUILD, ANN);
		await setAccount(GUILD, ANN, {
			received: ["an earlier one"],
			cosmetics: ["leaf"],
			pet: {
				petId: "dog",
				trip: { leftAt: new Date(), welcomed: false, place: "town_square", strength: 1 },
			} as never,
		});
		const { id } = await startGiveaway(
			discord.client,
			discord.guild,
			{
				channelId: CHANNEL,
				prize: "Phoenix",
				description: "",
				winnerCount: 1,
				durationMs: DAY_MS,
				startAt: null,
				hostedBy: HOST,
				gift,
			},
			{ mayGive: true },
		);
		await enterGiveaway(discord.client, GUILD, id, ANN);

		await reset(GUILD);
		expect(await findAccount(GUILD, ANN)).toBeNull();
		await endGiveaway(discord.client, GUILD, id);
		await endGiveaway(discord.client, GUILD, id).catch(() => null);

		const after = await findAccount(GUILD, ANN);
		expect(after?.pet).toMatchObject({ petId: "phoenix", gift: true });
		expect(after?.pet?.trip ?? null).toBeNull();
		expect(after?.received).toEqual([id]);
		expect(after?.cosmetics).toEqual(expect.arrayContaining(["old_money", "day_one"]));
		expect(after?.cosmetics).not.toContain("leaf");
		discord.client.timers.stopAll();
	});

	it("changes nothing at all when it only looks", async () => {
		const before = [await everything(HERE), await fingerprintElsewhere(HERE), await MoneyDay.find().lean()];
		const text = planLines(await planReset(HERE)).join("\n");
		expect(text).toMatch(/Accounts +2 +2\n/);
		expect(text).toContain("gets the title Old Money");
		expect(text).toContain("Wallets and banks: 11,000 mesos");
		expect([await everything(HERE), await fingerprintElsewhere(HERE), await MoneyDay.find().lean()]).toEqual(before);
	});

	it("starts this server afresh, keeps its settings and leaves every other server as it was", async () => {
		const others = await fingerprintElsewhere(HERE);
		await reset(HERE);
		await expectFresh(others);
		expect((await getOrCreateAccount(HERE, ALICE)).prestige ?? 0).toBe(0);
		expect(await gapsIn(HERE)).toMatchObject({ undelivered: NO_GAPS.undelivered });
	});

	it.each(["savedLines", "setLockReason", "deleteEconomy", "bookClosing", "leftAfterReset"] as const)(
		"finishes when it is run again after stopping at %s",
		async (step) => {
			const others = await fingerprintElsewhere(HERE);
			const real = steps[step] as (...args: unknown[]) => unknown;
			jest.spyOn(steps, step as never).mockImplementationOnce(() => {
				throw new Error("power cut");
			});
			await expect(reset(HERE)).rejects.toThrow("power cut");
			expect(await EconomyLock.countDocuments({ guildId: HERE })).toBe(1);
			await expect(adjustWallet(HERE, ALICE, 5, "shift")).rejects.toThrow();

			(steps as unknown as Record<string, unknown>)[step] = real;
			// A stop while saving leaves a file that is never used, so the next one has a name of its own.
			if (readdirSync(mockFolder).includes(FILE) && step === "setLockReason") rmSync(join(mockFolder, FILE));
			await reset(HERE);
			await expectFresh(others);
		},
	);

	it("finishes from halfway through the deletion", async () => {
		const others = await fingerprintElsewhere(HERE);
		jest.spyOn(steps, "deleteEconomy").mockImplementationOnce(async (guildId) => {
			await Economy.deleteMany({ guildId });
			throw new Error("power cut");
		});
		await expect(reset(HERE)).rejects.toThrow("power cut");
		await reset(HERE);
		await expectFresh(others);
	});

	it("puts everything back exactly as it was, whatever happened since", async () => {
		const others = await fingerprintElsewhere(HERE);
		await reset(HERE);
		await getOrCreateAccount(HERE, ALICE);
		await adjustWallet(HERE, ALICE, 40, "shift");
		await undo(HERE, FILE);

		const back = await everything(HERE);
		expect(back["economies"]?.map(({ userId, wallet }) => [userId, wallet])).toEqual([
			[ALICE, 5_500],
			[BOB, 5_500],
		]);
		expect(back["economies"]?.[0]).toMatchObject({ prestige: 2, job: "Doctor" });
		expect(back["economies"]?.some(({ shut }) => shut !== undefined)).toBe(false);
		expect(back["lotteries"]?.[0]).toMatchObject({ prizePool: 5_300 });
		expect(back["economyclosures"]).toHaveLength(1);
		expect(back["servergoals"]).toHaveLength(1);
		expect(await fingerprintElsewhere(HERE)).toBe(others);
		expect(await unbookedIn(HERE)).toEqual(nothingUnbooked);
		await adjustWallet(HERE, ALICE, 5, "shift");
		expect((await findAccount(HERE, ALICE))?.wallet).toBe(5_505);
	});

	it("remembers who was here, gives them their title when they return, and an undo forgets it", async () => {
		const start = Date.now();
		await reset(HERE);
		expect((await lookAtAccount(HERE, ALICE)).openingTitles).toEqual(["old_money", "day_one"]);
		expect((await getOrCreateAccount(HERE, ALICE)).cosmetics).toEqual(["old_money", "day_one"]);
		expect((await getOrCreateAccount(HERE, "200000000000000009")).cosmetics).toEqual(["day_one"]);
		expect(await openingTitlesFor(HERE, ALICE, start + 8 * DAY_MS)).toEqual(["old_money"]);
		expect((await getOrCreateAccount(OTHER, "200000000000000009")).cosmetics ?? []).toEqual([]);

		await undo(HERE, FILE);
		expect(await openingTitlesFor(HERE, ALICE)).toEqual([]);
	});

	it("gives back the two titles of a moment, and no other", async () => {
		await setAccount(HERE, ALICE, { cosmetics: ["team_player", "leaf"], deeds: { scout: 50 } });
		await reset(HERE);
		expect((await lookAtAccount(HERE, ALICE)).openingTitles).toEqual([
			"old_money",
			"day_one",
			"team_player",
			"stash_finder",
		]);
		expect((await getOrCreateAccount(HERE, ALICE)).cosmetics).toEqual([
			"old_money",
			"day_one",
			"team_player",
			"stash_finder",
		]);
		expect((await getOrCreateAccount(HERE, BOB)).cosmetics).toEqual(["old_money", "day_one"]);
	});

	it("gives them back after a reset that did not, to an open account and to one opened later, once", async () => {
		await setAccount(HERE, ALICE, { cosmetics: ["team_player"] });
		await setAccount(HERE, BOB, { cosmetics: ["stash_finder"] });
		await reset(HERE);
		await EconomyOpeningEntry.updateOne({ guildId: HERE }, { $unset: { keptTitles: 1 } });
		await getOrCreateAccount(HERE, ALICE);
		const others = await fingerprintElsewhere(HERE);

		await titles(HERE, FILE);
		await titles(HERE, FILE);

		expect((await findAccount(HERE, ALICE))?.cosmetics).toEqual(["old_money", "day_one", "team_player"]);
		expect((await getOrCreateAccount(HERE, BOB)).cosmetics).toEqual(["old_money", "day_one", "stash_finder"]);
		expect((await EconomyOpeningEntry.findOne({ guildId: HERE }).lean())?.keptTitles).toHaveLength(2);
		expect(await fingerprintElsewhere(HERE)).toBe(others);
	});

	it("gives no titles back in a server that was never reset", async () => {
		await reset(HERE);
		await EconomyOpeningEntry.deleteMany({});
		await expect(titles(HERE, FILE)).rejects.toThrow("never reset");
	});

	it("keeps remembering the members of an earlier reset after another one", async () => {
		await reset(HERE);
		rmSync(join(mockFolder, FILE));
		await reset(HERE);
		expect(await openingTitlesFor(HERE, BOB)).toEqual(["old_money", "day_one"]);
	});

	it("takes no file that is broken or another server's, and no economy shut for something else", async () => {
		await reset(HERE);
		await expect(undo(OTHER, FILE)).rejects.toThrow("another server's");
		writeFileSync(
			join(mockFolder, "short.jsonl"),
			`${JSON.stringify({ server: OTHER, records: 9, unbooked: null })}\n`,
		);
		await expect(undo(OTHER, "short.jsonl")).rejects.toThrow("not whole");
		await lockEconomy(OTHER, "maintenance");
		await expect(reset(OTHER)).rejects.toThrow("shut for something else");
		expect((await everything(OTHER))["economies"]).toHaveLength(2);
	});

	it("still shows money nobody booked, rather than hiding it in the closing entry", async () => {
		await setAccount(HERE, BOB, { wallet: 6_500 });
		await reset(HERE);
		expect(await unbookedIn(HERE)).toEqual({ ...nothingUnbooked, liquid: 1_000 });
	});

	it("never reaches another server when a step is repeated", async () => {
		const others = await fingerprintElsewhere(HERE);
		await deleteEconomy(HERE);
		await deleteEconomy(HERE);
		expect(await fingerprintElsewhere(HERE)).toBe(others);
	});

	it("knows of every collection that holds money or belongs to the economy", async () => {
		const models = join(__dirname, "../../src/database/models");
		for (const file of readdirSync(models)) if (file.endsWith(".schema.ts")) await import(join(models, file));
		const missed = Object.values(mongoose.models)
			.filter(({ schema }) => schema.path("guildId") !== undefined)
			.filter(
				({ schema, modelName }) =>
					schema.path("owed") !== undefined ||
					/econom|money|bount|heist|lotter|stash|goal|contract|casino/i.test(modelName),
			)
			.map((model) => model.collection.collectionName)
			.filter((name) => !SAVED_COLLECTIONS.includes(name))
			.sort();
		expect(missed).toEqual(KEPT);
	});
});
