import { drawWinners, fairPick } from "@lib/giveaways/giveawayDraw.util";

const anybody = () => Promise.resolve(true);

/** Runs the draw once for every possible sequence of picks, so what comes out is exact and not a sample. */
async function everyDraw(entrants: string[], count: number, canWin: (id: string) => Promise<boolean>) {
	const odds = new Map<string, number>();
	const walk = async (path: number[]): Promise<void> => {
		const widths: number[] = [];
		const winners = await drawWinners(entrants, count, canWin, (below) => {
			widths.push(below);
			return path[widths.length - 1] ?? 0;
		});
		const open = widths.length > path.length ? widths[path.length] : undefined;
		if (open !== undefined) {
			for (let next = 0; next < open; next += 1) await walk([...path, next]);
			return;
		}
		const chance = widths.reduce((product, width) => product / width, 1);
		for (const winner of winners) odds.set(winner, (odds.get(winner) ?? 0) + chance);
	};
	await walk([]);
	return odds;
}

describe("drawWinners", () => {
	it("gives everybody exactly the same chance, wherever they are in the list", async () => {
		const odds = await everyDraw(["a", "b", "c", "d", "e"], 2, anybody);

		expect([...odds.keys()].sort()).toEqual(["a", "b", "c", "d", "e"]);
		for (const chance of odds.values()) expect(chance).toBeCloseTo(2 / 5, 10);
	});

	/** Handing a turned-down winner's place to their neighbour would favour whoever entered beside a leaver. */
	it("shares the place of somebody who cannot win equally between the rest", async () => {
		const odds = await everyDraw(["a", "left", "c", "d"], 1, (id) => Promise.resolve(id !== "left"));

		expect([...odds.keys()].sort()).toEqual(["a", "c", "d"]);
		for (const chance of odds.values()) expect(chance).toBeCloseTo(1 / 3, 10);
	});

	/** The library this replaced gave up halfway through the list, so prizes went unwon with people still waiting. */
	it("keeps going until the prizes are won or nobody is left", async () => {
		const entrants = Array.from({ length: 50 }, (_, index) => String(index));
		const last = (id: string) => Promise.resolve(Number(id) >= 48);

		expect((await drawWinners(entrants, 3, last)).sort()).toEqual(["48", "49"]);
	});

	it("counts somebody listed twice once, and never draws them twice", async () => {
		const odds = await everyDraw(["a", "a", "b"], 1, anybody);

		expect(odds.get("a")).toBeCloseTo(1 / 2, 10);
		expect((await drawWinners(["a", "a", "b"], 5, anybody)).sort()).toEqual(["a", "b"]);
	});

	it("draws nobody from nobody", async () => {
		expect(await drawWinners([], 3, anybody)).toEqual([]);
	});

	/** A failed lookup is not a reason to lose, so it stops the draw rather than passing over whoever it was. */
	it("throws rather than skipping somebody it could not look up", async () => {
		await expect(drawWinners(["a"], 1, () => Promise.reject(new Error("503")))).rejects.toThrow("503");
	});
});

/** Eight standard deviations out: a fair pick does not fail this in any realistic number of runs. */
it("picks evenly with the system's own randomness", () => {
	const people = 200;
	const draws = 100_000;
	const won = Array.from({ length: people }, () => 0);
	for (let index = 0; index < draws; index += 1) {
		const pick = fairPick(people);
		won[pick] = (won[pick] ?? 0) + 1;
	}

	// Chi-squared with 199 degrees of freedom has a mean of 199 and a standard deviation of about 20.
	const expected = draws / people;
	const chiSquared = won.reduce((total, count) => total + (count - expected) ** 2 / expected, 0);
	expect(chiSquared).toBeLessThan(199 + 8 * 20);
});
