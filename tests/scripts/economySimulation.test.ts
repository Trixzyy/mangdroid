import { contribute, isFilled, openContract, paidFor, targetFor } from "../../scripts/economySimulation/contracts";
import { POPULATION } from "../../scripts/economySimulation/people";
import { stream } from "../../scripts/economySimulation/random";
import { ACTIVITIES, type Activity, CONTRACT, CONTRACTS, RULES, STEPS } from "../../scripts/economySimulation/rules";
import { countShifts, HABITS, newWork, shiftsOn } from "../../scripts/economySimulation/schedule";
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

		expect(Math.abs(countShifts(HABITS[group], 180, null).aDayPlayed - measured)).toBeLessThan(measured * 0.05);
	});

	it("never works two shifts closer together than the wait, over many days", () => {
		const state = newWork();
		const times = Array.from({ length: 200 }, (_, day) =>
			shiftsOn(day, HABITS.heavy, state, 180, null, 2, (name) => stream(1, name, day)),
		).flat();
		const gaps = times.slice(1).map((time, index) => time - times[index]!);

		expect(times.length).toBeGreaterThan(200);
		expect(Math.min(...gaps)).toBeGreaterThanOrEqual(180);
	});

	it.each([30, 60])("starts a shift up to %i minutes early, and never twice within 24 hours", (minutes) => {
		const state = newWork();
		const times = Array.from({ length: 400 }, (_, day) =>
			shiftsOn(day, HABITS.heavy, state, 180, { minutes }, 2, (name) => stream(1, name, day)),
		).flat();
		// Each wait runs from the shift that was really worked, so a gap is never shorter than the wait less the break.
		const gaps = times.slice(1).map((time, index) => ({ time, gap: time - times[index]! }));
		const early = gaps.filter(({ gap }) => gap < 180).map(({ time }) => time);
		const apart = early.slice(1).map((time, index) => time - early[index]!);

		expect(early.length).toBeGreaterThan(50);
		expect(Math.min(...gaps.map(({ gap }) => gap))).toBeGreaterThanOrEqual(180 - minutes);
		expect(Math.min(...apart)).toBeGreaterThanOrEqual(1440);
	});

	it("pays back later in calendar days for somebody who does not play every day", () => {
		const every = countShifts(HABITS.heavy, 180, null);
		const some = countShifts(HABITS.heavy, 180, null, { active: 0.5 });

		expect(every.aCalendarDay).toBe(every.aDayPlayed);
		expect(some.aDayPlayed).toBeCloseTo(every.aDayPlayed, 0);
		expect(some.aCalendarDay).toBeLessThan(some.aDayPlayed * 0.6);
	});
});

describe("the approved rules", () => {
	const gapsBetween = (rules: (typeof RULES)[keyof typeof RULES]): number[] =>
		SEEDS.flatMap((seed) => {
			const { taken } = simulate(rules, { seed, days: DAYS });
			return taken.flatMap(({ target, minute }, index) => {
				const next = taken.slice(index + 1).find((later) => later.target === target);
				return next === undefined ? [] : [next.minute - minute];
			});
		});

	it("leaves an hour between two robberies that took something from one person, and today does not", () => {
		expect(Math.min(...gapsBetween(RULES.launch))).toBeGreaterThanOrEqual(60);
		expect(Math.min(...gapsBetween(RULES.today))).toBeLessThan(60);
	});

	it("pays 500 on a day all three quests were finished, and the prestige share only on top of that", () => {
		for (const seed of SEEDS) {
			const today = simulate(RULES.today, { seed, days: 180 });
			const launch = simulate(RULES.launch, { seed, days: 180 });

			expect(today.questDays.all).toBeGreaterThan(0);
			expect(today.ledger["all three quests"]).toBe(today.questDays.all * 500);
			expect(launch.ledger["all three quests"]).toBeGreaterThanOrEqual(launch.questDays.all * 500);
		}
		const prestiged = SEEDS.map((seed) => simulate(RULES.launch, { seed, days: 180 }));
		expect(prestiged.some((run) => run.ledger["all three quests"]! > run.questDays.all * 500)).toBe(true);
	});

	it("has the eight First steps, worth 1,000 mesos, and pays each once", () => {
		const mesos: number[] = Object.values(STEPS).map((step) => ("mesos" in step ? step.mesos : 0));
		expect(mesos).toHaveLength(8);
		expect(mesos.reduce((sum, amount) => sum + amount, 0)).toBe(1000);

		for (const seed of SEEDS) {
			const run = simulate(RULES.launch, { seed, days: DAYS });
			const paid = Object.entries(STEPS).reduce(
				(sum, [name, step]) => sum + ("mesos" in step ? step.mesos : 0) * run.steps[name as keyof typeof STEPS],
				0,
			);
			expect(run.ledger["first steps"]).toBe(paid);
			expect(run.steps.fiveCasts).toBeGreaterThan(0);
			expect(run.steps.job).toBe(run.steps.shift);
		}
	});

	it("uses the Padlock from a daily quest on the next attempt", () => {
		const runs = SEEDS.map((seed) => simulate(RULES.launch, { seed, days: DAYS }));

		expect(runs.some((run) => run.robberies.padlocked > 0)).toBe(true);
		for (const run of runs) expect(run.robberies.padlocked).toBeLessThanOrEqual(run.steps.quest);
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
