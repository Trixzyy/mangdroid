import { ECONOMY } from "@config/constants";
import { planRobbery, ROBBERY_SCENES, ROBBERY_STYLES, styleOdds, takeBackFrom } from "@lib/economy/robbery.util";

const total = ROBBERY_SCENES.reduce((sum, rule) => sum + rule.weight, 0);

/** A roll that answers `first` for the scene and `rest` for everything after. */
function script(first: number, rest = 0): (max: number) => number {
	let calls = 0;
	return (max) => {
		calls += 1;
		return Math.min(max - 1, calls === 1 ? first : rest);
	};
}

describe("how a robbery goes", () => {
	/** The help article quotes the success chance, so the scenes have to add up to it exactly. */
	it("succeeds exactly as often as the help article says", () => {
		const successes = ROBBERY_SCENES.filter((rule) => rule.success).reduce((sum, rule) => sum + rule.weight, 0);

		expect(successes / total).toBeCloseTo(ECONOMY.robSuccessChance);
	});

	it("never fines more than the article's stated fine", () => {
		for (const rule of ROBBERY_SCENES) expect(rule.fine ?? 0).toBeLessThanOrEqual(ECONOMY.robFinePercent);
	});

	/** The embed has to say who was robbed and what it cost, so every line that moves money has to name the amount. */
	it("names the amount in every line of a scene that moves money", () => {
		for (const rule of ROBBERY_SCENES.filter((found) => found.take !== undefined || (found.fine ?? 0) > 0)) {
			for (const line of rule.lines) expect(line).toContain("{amount}");
		}
	});
});

describe("the three ways to rob somebody", () => {
	it("adds every way's outcomes up to 100, so the odds shown are the odds played", () => {
		for (const { scenes } of Object.values(ROBBERY_STYLES)) {
			expect(scenes.reduce((sum, rule) => sum + rule.weight, 0)).toBe(100);
		}
		expect(styleOdds("quick").chance).toBeCloseTo(0.55);
		expect(styleOdds("normal").chance).toBeCloseTo(ECONOMY.robSuccessChance);
		expect(styleOdds("big").chance).toBeCloseTo(0.2);
	});

	/** The button promises that a quick grab never costs anything. */
	it("never charges a failed quick grab, and always charges a failed big one the same", () => {
		const wallets = { robber: 50_000, target: 5_000 };
		for (let first = 55; first < 100; first += 1) {
			expect(planRobbery(wallets, "quick", script(first)).amount).toBe(0);
		}
		for (let first = 20; first < 100; first += 1) {
			expect(planRobbery(wallets, "big", script(first))).toMatchObject({ amount: ECONOMY.robBigStake });
		}
	});

	it("takes the money back from wherever it was put, and never more than was stolen", () => {
		expect(takeBackFrom(500, { wallet: 900, bank: 9_000 })).toEqual({ from: "wallet", amount: 500 });
		expect(takeBackFrom(500, { wallet: 0, bank: 9_000 })).toEqual({ from: "bank", amount: 500 });
		expect(takeBackFrom(500, { wallet: 200, bank: 100 })).toEqual({ from: "wallet", amount: 200 });
		expect(takeBackFrom(500, { wallet: 0, bank: 0 }).amount).toBe(0);
	});
});

describe("planning a robbery", () => {
	it("costs nothing when the robber simply walks away", () => {
		const slipped = ROBBERY_SCENES.findIndex((rule) => rule.scene === "slipped");
		const start = ROBBERY_SCENES.slice(0, slipped).reduce((sum, rule) => sum + rule.weight, 0);

		expect(planRobbery({ robber: 1_000, target: 5_000 }, "normal", script(start)).amount).toBe(0);
	});
});
