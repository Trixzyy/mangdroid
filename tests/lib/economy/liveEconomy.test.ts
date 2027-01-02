import { Collection, type Guild } from "discord.js";
import { setAccount } from "../../helpers/economyAccount";
import { describeWithMongo } from "../../helpers/mongo";
import { DAY_MS, HOUR_MS } from "@config/constants";
import { EconomyOpeningEntry } from "@database/models/economyOpening.schema";
import { EconomyPulseEntry } from "@database/models/economyPulse.schema";
import { lockEconomy } from "@database/repositories/economyLockRepository";
import { pulsesSince, purgePulses, writePulses } from "@database/repositories/economyPulseRepository";
import { type LiveAccount } from "@database/repositories/economyRepository";
import { countPulses } from "@jobs/economyPulse.util";
import {
	growthPoints,
	liveBreakdowns,
	liveDays,
	liveFigures,
	liveRecord,
	readLiveEconomy,
} from "@lib/economy/liveEconomy.util";

const GUILD = "900000000000000001";
const OTHER = "900000000000000002";
const NOW = Date.UTC(2027, 0, 2, 12, 20);

const account = (over: Partial<LiveAccount> = {}): LiveAccount => ({
	userId: "1",
	wallet: 0,
	bank: 0,
	job: "Unemployed",
	...over,
});

describe("the figures of a live economy", () => {
	it("is all zeroes, and never a division by nothing, in an empty server", () => {
		expect(liveFigures([], 0, NOW)).toEqual({
			wallet: 0,
			bank: 0,
			held: 0,
			property: 0,
			accounts: 0,
			average: 0,
			median: 0,
			topTenShare: 0,
			activeToday: 0,
			activeWeek: 0,
		});
		expect(liveFigures([account()], 0, NOW).topTenShare).toBe(0);
	});

	it("finds the middle account, what the ten richest have, and who played lately", () => {
		const accounts = Array.from({ length: 12 }, (_, index) =>
			account({ userId: String(index), wallet: index, bank: index, lastActive: new Date(NOW - index * DAY_MS) }),
		);

		const figures = liveFigures(accounts, 9, NOW);
		expect(figures).toMatchObject({ wallet: 66, bank: 66, held: 9, average: 11, median: 11 });
		expect(figures).toMatchObject({ activeToday: 1, activeWeek: 7 });
		expect(figures.topTenShare).toBeCloseTo(130 / 132);
	});

	it("counts jobs, catches and pets by kind, and never shows the name an owner gave a pet", () => {
		const pet = { petId: "lynx", name: "Mr Secret" } as LiveAccount["pet"];
		const found = liveBreakdowns([
			account({ job: "Doctor", pet: pet ?? null, catchLog: { sardine: { count: 2, best: 1 } } }),
			account({ job: "Doctor", catchLog: { sardine: { count: 3, best: 1 } } }),
			account(),
		]);

		expect(found.jobs).toEqual([{ id: "Doctor", name: "Doctor", count: 2 }]);
		expect(found.jobless).toBe(1);
		expect(found.pets).toMatchObject([{ id: "lynx", count: 1 }]);
		expect(JSON.stringify(found)).not.toContain("Secret");
		expect(found.catches).toMatchObject([{ id: "sardine", count: 5 }]);
	});

	it("adds up what everybody did, with older accounts that lack the newer fields", () => {
		const record = liveRecord([
			account({ worked: 4, robberySuccess: 1, robberyFailed: 2, deeds: { fish: 3, quest: 1 }, achievements: [{}] }),
			account(),
		]);
		expect(record).toMatchObject({ shifts: 4, fishing: 3, quests: 1, achievements: 1, robberies: { won: 1, lost: 2 } });
	});
});

describe("the growth line", () => {
	it("takes the last count of each step, leaves an uncounted step empty and starts at the first count", () => {
		const points = growthPoints(
			[
				{ at: NOW, value: 50 },
				{ at: NOW - 3 * HOUR_MS, value: 20 },
				{ at: NOW - 3 * HOUR_MS - 60_000, value: 10 },
				{ at: NOW - 40 * DAY_MS, value: 999 },
			],
			"day",
			NOW,
		);
		expect(points.map(({ value }) => value)).toEqual([20, null, null, 50]);
		expect(points.at(-1)?.at).toBe(new Date(NOW).toISOString());
	});
});

describe("earned and spent", () => {
	it("leaves out stakes on their way to the bot and back, and counts a transfer once", () => {
		const line = (source: string, kind: "created" | "destroyed" | "moved" | "held", amount: number) => ({
			source,
			kind,
			amount,
		});
		const liquid = [
			line("shift", "created", 100),
			line("item", "destroyed", -30),
			line("heist-stake", "held", -50),
			line("transfer-sent", "moved", -7),
			line("transfer-received", "moved", 7),
		];
		const held = [line("heist-stake", "held", 50), line("heist-lost", "destroyed", -50)];
		const report = {
			daily: [
				{ day: "2027-01-01", count: null, flows: { liquid, held, property: [] } },
				{ day: "2027-01-02", count: null, flows: null },
			],
		};
		const day = { day: "2027-01-01", earned: 100, spent: 80, between: 7 };
		expect(liveDays(report, true)).toEqual([
			{
				...day,
				earnedFrom: [{ source: "shift", amount: 100 }],
				spentOn: [
					{ source: "heist-lost", amount: 50 },
					{ source: "item", amount: 30 },
				],
			},
		]);
		expect(liveDays(report, false)).toEqual([{ ...day, earnedFrom: [], spentOn: [] }]);
	});
});

describeWithMongo("the live economy of a server", () => {
	const guild = {
		id: GUILD,
		client: {},
		members: { cache: new Collection(), fetch: jest.fn(() => Promise.resolve(new Collection())) },
	} as unknown as Guild;

	async function fill(guildId: string, people: number, bank: number): Promise<void> {
		for (let index = 0; index < people; index += 1)
			await setAccount(guildId, String(100 + index), { bank: bank + index });
	}

	it("counts each server with enough accounts once an hour, and no locked one", async () => {
		await fill(GUILD, 5, 100);
		await fill(OTHER, 4, 100);
		const hour = new Date(Math.floor(NOW / HOUR_MS) * HOUR_MS);

		await countPulses(NOW);
		await setAccount(GUILD, "100", { bank: 9_000 });
		await writePulses(hour);
		expect(await EconomyPulseEntry.find().lean().exec()).toEqual([
			{ _id: `${GUILD}:${hour.toISOString()}`, guildId: GUILD, at: hour, liquid: 510 },
		]);

		await lockEconomy(GUILD, "maintenance");
		await writePulses(new Date(hour.getTime() + HOUR_MS));
		expect(await pulsesSince(GUILD, hour)).toHaveLength(1);
		await purgePulses(GUILD);
		expect(await pulsesSince(GUILD, hour)).toHaveLength(0);
	});

	it("shows one server's own members, and no total from before its reset", async () => {
		await fill(GUILD, 5, 1_000);
		await fill(OTHER, 6, 777_000);
		const openedAt = new Date(NOW - 3 * HOUR_MS);
		await EconomyOpeningEntry.create({ guildId: GUILD, openedAt, memberIds: [] });
		await EconomyPulseEntry.create([
			{ _id: "old", guildId: GUILD, at: new Date(NOW - 5 * HOUR_MS), liquid: 4_957_333 },
			{ _id: "new", guildId: GUILD, at: new Date(NOW - 2 * HOUR_MS), liquid: 3_000 },
			{ _id: "theirs", guildId: OTHER, at: new Date(NOW - HOUR_MS), liquid: 777_015 },
		]);

		const live = await readLiveEconomy(guild, "day", NOW);
		expect(live.growth.map(({ value }) => value)).toEqual([0, 3_000, null, 5_010]);
		expect(live).toMatchObject({ openedOn: "2027-01-02", now: { accounts: 5, bank: 5_010 } });
		expect(live.people.map(({ bank }) => bank)).toEqual([1_004, 1_003, 1_002, 1_001, 1_000]);
		expect(JSON.stringify(live)).not.toMatch(/4957333|777/);
	});

	it("keeps the line back while a total would be nearly one member's balance", async () => {
		await fill(GUILD, 4, 1_000);

		const live = await readLiveEconomy(guild, "week", NOW);
		expect(live.growth).toEqual([]);
		expect(live.people).toHaveLength(4);
	});
});
