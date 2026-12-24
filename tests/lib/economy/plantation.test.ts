import { LUCK, PLANTATION } from "@config/constants";
import {
	haulOf,
	plantationPerTrip,
	stackMangoTakes,
	type VisitKind,
	visitKind,
	visitNews,
	visitText,
} from "@lib/economy/plantation.util";

const STEPS = 10_000;

describe("Mango's Plantation", () => {
	it("splits visits 72, 20 and 8 in a hundred", () => {
		const count: Record<VisitKind, number> = { haul: 0, robbed: 0, stash: 0 };
		for (let step = 0; step < STEPS; step += 1) count[visitKind(step / STEPS)] += 1;
		expect(count).toEqual({ haul: 7200, robbed: 2000, stash: 800 });
	});

	/** Pinned: the most this place can add to an average trip, which is the budget it was given. */
	it("adds about 34 mesos to an average trip at the very most, and pays between 2,500 and 6,000", () => {
		expect(plantationPerTrip()).toBeCloseTo(34, 0);
		expect([haulOf(0, 100), haulOf(0.999_999, 100)]).toEqual([2500, 6000]);
		expect(haulOf(0, 50)).toBe(1250);
	});

	it("takes the best stack, no more of it than the cap is worth, and only catches it knows", () => {
		expect(stackMangoTakes(undefined)).toBeNull();
		expect(stackMangoTakes([{ itemId: "gone_fish", quantity: 4 }])).toBeNull();
		expect(
			stackMangoTakes([
				{ itemId: "sardine", quantity: 9 },
				{ itemId: "white_stag", quantity: 4 },
			]),
		).toEqual({ itemId: "white_stag", quantity: 2 });
	});

	it("has something different to say each time, and keeps to the outcome", () => {
		const said = (kind: VisitKind) =>
			new Set([0, 0.3, 0.6, 0.99].map((roll) => visitText({ kind, amount: 3000 }, roll)));
		for (const kind of ["haul", "robbed", "stash"] as const) {
			expect(said(kind).size).toBe(4);
			for (const line of said(kind)) expect(line).toContain("3,000");
		}
	});

	it("tells the server who found it, never how much they lost", () => {
		const robbed = visitNews("Alice", { kind: "robbed", amount: 4321 });
		expect(robbed).toContain(PLANTATION.name);
		expect(robbed).toContain("Alice");
		expect(robbed).not.toContain("4,321");
	});

	it("leaves a Golden Mango stronger and longer than a smoothie, and under the cap", () => {
		expect(LUCK.goldenMango.luck).toBeGreaterThan(LUCK.smoothie.luck);
		expect(LUCK.goldenMango.uses).toBeGreaterThan(LUCK.smoothie.uses);
		expect(LUCK.goldenMango.luck + 10).toBeLessThanOrEqual(LUCK.cap);
	});
});
