import { HOUR_MS } from "@config/constants";
import { incomeOf, nextPayoutAt, payoutHour } from "@lib/economy/passiveIncome.util";

const NOW = Date.parse("2026-12-06T12:20:00.000Z");
const fresh = new Date(NOW - 60_000);
const longAgo = new Date(NOW - 30 * 24 * HOUR_MS);

const pet = (lastFed: Date, lastWalked: Date) => ({
	petId: "dragon",
	name: "Ember",
	type: "dragon",
	emoji: "🐉",
	happiness: 100,
	hunger: 100,
	purchasedAt: longAgo,
	lastFed,
	lastWalked,
});

describe("incomeOf", () => {
	it("lists each source with its hourly pay and adds them up by the hour and the day", () => {
		const income = incomeOf(
			{
				house: { houseId: "mansion", name: "Mansion", emoji: "🏰", value: 0, purchasedAt: longAgo },
				businesses: [
					{
						businessId: "coffee_shop",
						name: "Coffee shop",
						emoji: "☕",
						level: 1,
						income: 0,
						purchasedAt: longAgo,
						lastCollected: null,
					},
				],
			},
			NOW,
		);

		expect(income.sources.map((source) => source.kind)).toEqual(["house", "business"]);
		expect(income.sources.every((source) => source.perHour > 0)).toBe(true);
		expect(income.perHour).toBe(income.sources[0]!.perHour + income.sources[1]!.perHour);
		expect(income.perDay).toBe(income.perHour * 24);
	});

	/** A pet's income bonus was shown in the shop and on /pet, and never paid by anything. */
	it("pays a looked-after legendary its allowance, scaled by pet strength, and pauses it while neglected", () => {
		const happy = incomeOf({ pet: pet(fresh, fresh) }, NOW).sources[0];
		expect(happy).toEqual(expect.objectContaining({ kind: "pet", name: "Ember" }));
		expect(happy?.perHour).toBeGreaterThan(0);
		expect(happy?.pausedBecause).toBeUndefined();
		expect(incomeOf({ pet: pet(fresh, fresh) }, NOW, 100, 50).perHour).toBe(125);
		expect(incomeOf({ pet: { ...pet(fresh, fresh), petId: "hamster" } }, NOW).sources).toEqual([]);

		const starving = incomeOf({ pet: pet(longAgo, fresh) }, NOW);
		expect(starving.perHour).toBe(0);
		expect(starving.sources[0]?.pausedBecause).toBe("starving");
	});

	it("earns nothing from an account with nothing, or a record missing every field", () => {
		expect(incomeOf({}, NOW)).toEqual({ sources: [], perHour: 0, perDay: 0 });
		expect(incomeOf({ house: null, businesses: [], pet: null }, NOW).perHour).toBe(0);
	});
});

describe("the payout clock", () => {
	it("says the next hour once this one is paid, and nothing while it is still due", () => {
		const hour = payoutHour(NOW);

		expect(nextPayoutAt(hour, NOW)).toEqual(new Date("2026-12-06T13:00:00.000Z"));
		expect(nextPayoutAt(hour - 1, NOW)).toBeNull();
		expect(nextPayoutAt(undefined, NOW)).toBeNull();
	});
});
