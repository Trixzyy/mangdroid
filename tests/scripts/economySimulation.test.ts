import { contribute, isFilled, openContract, paidFor, targetFor } from "../../scripts/economySimulation/contracts";
import { POPULATION } from "../../scripts/economySimulation/people";
import { stream } from "../../scripts/economySimulation/random";
import { ACTIVITIES, type Activity, CONTRACT, CONTRACTS, RULES } from "../../scripts/economySimulation/rules";
import { averageShifts, HABITS, shiftsOn } from "../../scripts/economySimulation/schedule";
import { simulate } from "../../scripts/economySimulation/simulate";
import { ECONOMY } from "@config/constants";

const SEEDS = [1, 2, 3];
const DAYS = 60;
const none = Object.fromEntries(ACTIVITIES.map((activity) => [activity, 0])) as Record<Activity, number>;
const people = Object.values(POPULATION).reduce((sum, group) => sum + group.size, 0);

/** A handful of short runs: enough to trust the machinery. The numbers in the report come from `npm run sim:economy`. */
describe("the economy simulation", () => {
	it("has the 54 people that were measured", () => {
		expect(people).toBe(54);
	});

	it("gives the same answer for the same seed, and another for another", () => {
		const run = simulate(RULES.launch, { seed: 1, days: DAYS });

		expect(simulate(RULES.launch, { seed: 1, days: DAYS })).toEqual(run);
		expect(simulate(RULES.launch, { seed: 2, days: DAYS }).at[DAYS]).not.toEqual(run.at[DAYS]);
	});

	it.each(Object.entries(RULES))("accounts for every meso under %s", (_, rules) => {
		for (const seed of SEEDS) {
			const run = simulate(rules, { seed, days: DAYS });
			const flows = Object.values(run.ledger).reduce((sum, amount) => sum + amount, 0);

			expect(run.at[DAYS]!.supply).toBe(people * ECONOMY.startingWallet + flows);
		}
	});

	it("puts the same people through every set of rules", () => {
		for (const seed of SEEDS) {
			const [today, launch] = [RULES.today, RULES.launch].map((rules) => simulate(rules, { seed, days: DAYS }));

			expect(launch!.assumed).toEqual(today!.assumed);
			expect(launch!.ledger.daily! / today!.ledger.daily!).toBeCloseTo(1, 1);
		}
	});

	it("never repairs a tool by more than it could do when it was new", () => {
		const repaired = SEEDS.map((seed) => simulate(RULES.launch, { seed, days: 180 }).mostRepaired);

		expect(Math.max(...repaired)).toBeGreaterThan(0);
		expect(Math.max(...repaired)).toBeLessThanOrEqual(1);
	});
});

describe("when people work", () => {
	it.each(["heavy", "regular", "occasional"] as const)("matches the shifts measured for the %s group", (group) => {
		const measured = POPULATION[group].shifts;

		expect(Math.abs(averageShifts(HABITS[group], 180, null) - measured)).toBeLessThan(measured * 0.05);
	});

	it("never works two shifts closer together than the wait, over many days", () => {
		const state = { lastWorked: -10_000 };
		const times = Array.from({ length: 200 }, (_, day) =>
			shiftsOn(day, HABITS.heavy, state, 180, null, 2, (name) => stream(1, name, day)),
		).flat();
		const gaps = times.slice(1).map((time, index) => time - times[index]!);

		expect(times.length).toBeGreaterThan(200);
		expect(Math.min(...gaps)).toBeGreaterThanOrEqual(180);
	});

	it("gives far less than 10% more shifts for a 10% shorter wait", () => {
		const before = averageShifts(HABITS.heavy, 180, null);
		const after = averageShifts(HABITS.heavy, 180, { kind: "shorter", share: 0.1 });

		expect(after).toBeGreaterThan(before);
		expect(after / before - 1).toBeLessThan(0.08);
	});

	it("starts at most one shift a day early", () => {
		const state = { lastWorked: -10_000 };
		const early = Array.from({ length: 200 }, (_, day) => {
			const times = shiftsOn(day, HABITS.heavy, state, 180, { kind: "early", minutes: 60 }, 2, (name) =>
				stream(1, name, day),
			);
			return times.slice(1).filter((time, index) => time - times[index]! < 180).length;
		});

		expect(Math.max(...early)).toBe(1);
	});
});

describe("a town contract", () => {
	const fill = (helpers: number, tries = 1000, expert = false) => {
		const contract = openContract(0, { ...none, fish: 90, work: 90, scout: 90 });
		for (let person = 0; person < helpers; person += 1) {
			for (const part of contract.parts) {
				for (let action = 0; action < tries; action += 1) contribute(contract, person, part, expert);
			}
		}
		return contract;
	};

	it("needs four people, however often three of them repeat themselves", () => {
		expect(isFilled(fill(3))).toBe(false);
		expect(isFilled(fill(3, 1000, true))).toBe(false);
		expect(isFilled(fill(4))).toBe(true);
	});

	it("sets every target so that four quarters fill it exactly", () => {
		for (const activity of ACTIVITIES) {
			for (let done = 0; done < 300; done += 1) expect((targetFor(activity, done) * CONTRACT.cap) % 1).toBe(0);
		}
	});

	it("counts a double-weight action once towards the three", () => {
		const contract = fill(4);
		contribute(contract, 9, "fish", true);
		contribute(contract, 9, "fish", true);

		expect(contract.own.get(9)).toEqual({ share: { fish: 4 }, actions: 2 });
		expect(paidFor(contract)).not.toContain(9);
		contribute(contract, 9, "work", true);
		expect(paidFor(contract)).toContain(9);
	});

	it("ignores an action it did not ask for, and one past the limit", () => {
		const contract = fill(1);

		expect(contribute(contract, 0, "fish", false)).toBe(false);
		expect(contribute(contract, 5, "hunt", false)).toBe(false);
	});

	it("pays nobody while a part is short", () => {
		expect(paidFor(fill(3))).toEqual([]);
	});

	it("names only activities the simulation counts", () => {
		expect(CONTRACTS.flatMap((contract) => contract.parts).filter((part) => !ACTIVITIES.includes(part))).toEqual([]);
	});
});
