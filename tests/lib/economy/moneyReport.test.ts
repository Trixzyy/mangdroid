import { describeWithMongo } from "../../helpers/mongo";
import { DAY_MS } from "@config/constants";
import { MoneyDay, type MoneyDayRecord, type MoneySnapshot } from "@database/models/economyDay.schema";
import { readMoneyReport } from "@lib/economy/moneyReport.util";

const GUILD = "900000000000000001";
const OTHER = "900000000000000002";
/** Late in the day in UTC, and already the 11th in Tokyo. */
const NOW = Date.UTC(2026, 0, 10, 23, 30);
const dayBack = (days: number): string => new Date(NOW - days * DAY_MS).toISOString().slice(0, 10);

function snapshot(over: Partial<MoneySnapshot> = {}): MoneySnapshot {
	return {
		liquid: 1000,
		held: 200,
		property: 300,
		since: null,
		unreconciled: null,
		undelivered: null,
		base: { liquid: 0, held: 0, property: 0, undelivered: 0 },
		...over,
	};
}

async function record(day: string, fields: Partial<MoneyDayRecord> = {}, guildId = GUILD): Promise<void> {
	await MoneyDay.create({ _id: `${guildId}:${day}`, guildId, day, applied: [], mark: "secret-mark", ...fields });
}

describeWithMongo("the money report", () => {
	it("says nothing has been counted in a server without records", async () => {
		expect(await readMoneyReport(GUILD, 30, NOW)).toEqual({ days: 30, countedSince: null, latest: null, daily: [] });
	});

	it("keeps the three kinds of money apart, each source with what it does, biggest first", async () => {
		await record(dayBack(1), {
			sources: {
				shift: { amount: 50, count: 1 },
				"heist-stake": { amount: -500, count: 3 },
				daily: { amount: 0, count: 2 },
				"long-gone-source": { amount: 7, count: 1 },
			} as MoneyDayRecord["sources"],
			held: { "heist-stake": { amount: 500, count: 3 }, "heist-lost": { amount: -500, count: 1 } },
			snapshot: snapshot(),
		});

		const [day] = (await readMoneyReport(GUILD, 7, NOW)).daily;
		expect(day?.count?.figures).toEqual({ liquid: 1000, held: 200, property: 300 });
		expect(day?.flows).toEqual({
			liquid: [
				{ source: "heist-stake", kind: "held", amount: -500 },
				{ source: "shift", kind: "created", amount: 50 },
				{ source: "long-gone-source", kind: null, amount: 7 },
			],
			held: [
				{ source: "heist-lost", kind: "destroyed", amount: -500 },
				{ source: "heist-stake", kind: "held", amount: 500 },
			],
			property: [],
		});
	});

	it("has no comparison for the first count, and passes on what did not match with its sign", async () => {
		await record(dayBack(2), { snapshot: snapshot() });
		const unreconciled = { liquid: -40, held: 0, property: 15 };
		await record(dayBack(1), { snapshot: snapshot({ since: dayBack(2), unreconciled, undelivered: -3 }) });

		const report = await readMoneyReport(GUILD, 7, NOW);
		expect(report.countedSince).toBe(dayBack(2));
		expect(report.daily.map(({ count }) => count?.comparison)).toEqual([
			null,
			{ since: dayBack(2), unreconciled, undelivered: -3 },
		]);
		expect(report.latest).toEqual(report.daily[1]?.count);
	});

	it("lists a day without a record as missing, and none from before the records began", async () => {
		await record(dayBack(4), { snapshot: snapshot() });
		await record(dayBack(2), { sources: { shift: { amount: 5, count: 1 } } });

		const { daily, latest } = await readMoneyReport(GUILD, 30, NOW);
		expect(daily.map(({ day, count, flows }) => [day, count !== null, flows !== null])).toEqual([
			[dayBack(4), true, true],
			[dayBack(3), false, false],
			[dayBack(2), false, true],
			[dayBack(1), false, false],
		]);
		expect(latest?.day).toBe(dayBack(4));
	});

	it("still knows the newest count when it is older than the period", async () => {
		await record(dayBack(20), { snapshot: snapshot({ liquid: 77 }) });

		const report = await readMoneyReport(GUILD, 7, NOW);
		expect(report.latest).toMatchObject({ day: dayBack(20), figures: { liquid: 77 } });
		expect(report.daily).toHaveLength(7);
		expect(report.daily.every(({ count, flows }) => count === null && flows === null)).toBe(true);
	});

	/** Totals of a day still going change within seconds of a payment, so reading them often would time each one. */
	it("leaves out the day that is not over, and how often anything happened", async () => {
		await record(dayBack(1), { sources: { shift: { amount: 50, count: 1 } }, snapshot: snapshot() });
		await record(dayBack(0), { sources: { prestige: { amount: -9999, count: 1 } } });

		const report = await readMoneyReport(GUILD, 7, NOW);
		expect(report.daily.at(-1)?.day).toBe(dayBack(1));
		for (const kept of ["9999", 'count":1', "secret-mark", "applied", "base"]) {
			expect(JSON.stringify(report)).not.toContain(kept);
		}
	});

	/** The other server has days before, between and after this one's, so each of the reads can be caught straying. */
	it("reads one server only", async () => {
		await record(dayBack(4), { snapshot: snapshot() });
		await record(dayBack(2), { sources: { shift: { amount: 5, count: 1 } }, snapshot: snapshot() });
		for (const day of [5, 3, 1]) await record(dayBack(day), { snapshot: snapshot({ liquid: 424_242 }) }, OTHER);

		const report = await readMoneyReport(GUILD, 7, NOW);
		expect(report).toMatchObject({ countedSince: dayBack(4), latest: { day: dayBack(2) } });
		expect(report.daily.map(({ day, count }) => [day, count !== null])).toEqual([
			[dayBack(4), true],
			[dayBack(3), false],
			[dayBack(2), true],
			[dayBack(1), false],
		]);
		expect(JSON.stringify(report)).not.toContain("424242");
		expect((await readMoneyReport(OTHER, 7, NOW)).latest?.figures.liquid).toBe(424_242);
	});
});
