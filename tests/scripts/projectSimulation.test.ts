import { type ProjectRules } from "../../scripts/economySimulation/project";
import { RULES } from "../../scripts/economySimulation/rules";
import { type Result, simulate } from "../../scripts/economySimulation/simulate";

const START = 20;
const PROJECT: ProjectRules = {
	startDay: START,
	sizing: "learned",
	stages: [3, 4, 5, 6, 7],
	first: 10_000,
	growth: 3,
	least: 500,
	cap: () => 0.25,
	eases: 0.5,
	attitude: { name: "Many care", givers: 0.7, ofEarnings: 0.15, ofSavings: 0.01 },
};
const run = (project?: ProjectRules): Result =>
	simulate(RULES.today, { seed: 3, days: 80, ...(project === undefined ? {} : { project }) });

describe("the project simulation", () => {
	const played = run(PROJECT);

	it("only takes money out, and takes exactly what was given", () => {
		expect(played.project!.given).toBeGreaterThan(0);
		expect(played.ledger.project).toBe(-played.project!.given);
	});

	it("leaves the server as it was until the project opens", () => {
		expect(played.supplyByDay.slice(0, START - 1)).toEqual(run().supplyByDay.slice(0, START - 1));
	});

	it("never finishes five stages in under four weeks and a day", () => {
		expect(played.project!.finished.length).toBeGreaterThan(0);
		for (const { startedOn, finishedOn } of played.project!.finished) {
			expect(finishedOn - startedOn + 1).toBeGreaterThanOrEqual(29);
		}
	});

	it("asks for at most three times what the stage before asked for", () => {
		const { asked } = played.project!;
		expect(asked[0]).toBe(PROJECT.first);
		asked.slice(1).forEach((price, index) => expect(price).toBeLessThanOrEqual(asked[index]! * PROJECT.growth));
	});

	it("gets a stage nobody can afford finished by halving it", () => {
		const dear = { ...PROJECT, first: 5_000_000 };
		expect(run({ ...dear, eases: 1 }).project!.asked).toHaveLength(1);
		expect(run(dear).project!.asked.length).toBeGreaterThan(1);
	});
});
