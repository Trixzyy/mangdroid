import { PETS } from "@config/constants";
import { petCard } from "@lib/economy/petCard.util";
import {
	boosted,
	careFactor,
	heistChanceWithPets,
	percentText,
	petEffects,
	perksOf,
	petWait,
} from "@lib/economy/petEffects.util";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 8, 12);

function pet(petId: string, hoursSinceCare = 0) {
	const at = new Date(NOW - hoursSinceCare * HOUR);
	return {
		petId,
		name: null,
		type: null,
		emoji: null,
		happiness: 100,
		hunger: 100,
		purchasedAt: at,
		lastFed: at,
		lastWalked: at,
	};
}

describe("careFactor", () => {
	/** The plan: full at 80, nothing at 20, a straight line between, so neglect fades rather than cuts off. */
	it("is whole from 80, nothing at 20 or below, and linear between", () => {
		expect([100, 80, 50, 20, 0].map(careFactor)).toEqual([1, 1, 0.5, 0, 0]);
	});
});

describe("perksOf", () => {
	it("adds one perk per rarity and keeps the ones below", () => {
		expect(perksOf("Common")).toEqual([]);
		expect(perksOf("Rare")).toEqual(["finder", "guard"]);
		expect(perksOf("Legendary")).toEqual(["finder", "guard", "swift", "generous"]);
	});
});

describe("petEffects", () => {
	it("is nothing without a pet, or with a species the bot no longer has", () => {
		expect(petEffects(null, NOW)).toBeNull();
		expect(petEffects({ ...pet("hamster"), petId: null }, NOW)).toBeNull();
		expect(petEffects(pet("gone"), NOW)).toBeNull();
	});

	it("gives a fed phoenix its whole effect, and half once a day of neglect has taken care to 50", () => {
		const fresh = petEffects(pet("phoenix"), NOW)!;
		expect(fresh).toMatchObject({ boost: 30, heistBonus: 0.03, allowance: 300, generousShare: PETS.generousShare });

		const neglected = petEffects(pet("phoenix", 25), NOW)!;
		expect(neglected.care).toBe(50);
		expect(neglected.boost).toBe(15);
		expect(neglected.allowance).toBe(150);
	});

	/** A server can make pets stronger, but a guard never stops a whole robbery. */
	it("scales with the server's pet strength, and caps the guard short of a whole robbery", () => {
		expect(petEffects(pet("phoenix"), NOW, 50)!.boost).toBe(15);
		expect(petEffects(pet("cat"), NOW, 300)!.guardShare).toBe(0.75);
		expect(petEffects(pet("cat"), NOW, 300)!.swiftShare).toBe(0);
	});
});

describe("what a pet changes", () => {
	it("adds the boost to an amount, rounding down, and leaves it alone without a pet", () => {
		expect(boosted(1000, petEffects(pet("phoenix"), NOW))).toBe(1300);
		expect(boosted(1000, null)).toBe(1000);
	});

	/** Heists were close to free money; pets help, but nothing passes 70%. */
	it("caps a heist with pets at 70%", () => {
		expect(heistChanceWithPets(2, [0.03, 0.03])).toBeCloseTo(0.5);
		expect(heistChanceWithPets(5, [0.03, 0.03, 0.03, 0.03, 0.03])).toBe(PETS.heistChanceCap);
	});

	it("shortens only gathering cooldowns for a swift pet", () => {
		const swift = petEffects(pet("wolf"), NOW);
		const tuning = { paceRate: 100 as const };
		expect(petWait("fish", tuning, swift)).toBe(Math.round(15 * 60_000 * 0.9));
		expect(petWait("work", tuning, swift)).toBe(petWait("work", tuning, null));
	});

	it("writes small percentages with a decimal and large ones whole", () => {
		expect([percentText(1.25), percentText(23.6)]).toEqual(["1.3%", "24%"]);
	});
});

describe("petCard", () => {
	it("says what a pet does now, its perks and allowance, and how care is limiting it", () => {
		const card = JSON.stringify(petCard(pet("tiger", 25), NOW, 100, "1"));
		expect(card).toContain("Protogen");
		expect(card).toContain("more from your daily");
		expect(card).toContain("an hour into your bank");
		expect(card).toContain("gives **50%** of its effect");
	});

	it("says a neglected pet does nothing", () => {
		const card = JSON.stringify(petCard(pet("hamster", 60), NOW, 100, "1"));
		expect(card).toContain("does nothing until it is fed and walked");
		expect(card).not.toContain("into your bank");
	});
});
