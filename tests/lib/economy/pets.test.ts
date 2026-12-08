import { PETS } from "@config/constants";
import { ALL_PETS, decayValue, findPet, petLook, petMeters, petStatus } from "@lib/economy/pets.util";

const HOUR = 3_600_000;

describe("the pet catalogue", () => {
	it("gives every pet a unique id, so lookups cannot collide", () => {
		expect(new Set(ALL_PETS.map((pet) => pet.id)).size).toBe(ALL_PETS.length);
	});

	/** The plan promises 3% for the cheapest up to 30% for the dearest, and food a tenth of what the boost earns. */
	it("boosts from 3% to 30% with price, and feeding never costs more than a tenth of the boost's daily worth", () => {
		const byPrice = [...ALL_PETS].sort((a, b) => a.price - b.price);
		expect(byPrice[0]!.boost).toBe(3);
		expect(byPrice.at(-1)!.boost).toBe(30);
		for (let index = 1; index < byPrice.length; index += 1) {
			expect(byPrice[index]!.boost).toBeGreaterThanOrEqual(byPrice[index - 1]!.boost);
		}
		for (const pet of ALL_PETS) {
			const earns = (PETS.casualDailyEarnings * pet.boost) / 100;
			expect(pet.feedCost).toBe(Math.max(PETS.feedMin, Math.round(earns * PETS.feedShare)));
			expect(pet.allowance > 0).toBe(pet.rarity === "Epic" || pet.rarity === "Legendary");
			expect(pet.allowance).toBeLessThanOrEqual(300);
		}
	});

	it("names every pet as the furry catalogue does, keeping the ids stored pets carry", () => {
		expect(ALL_PETS.map((pet) => pet.id)).toEqual([
			"hamster",
			"goldfish",
			"guinea_pig",
			"budgie",
			"turtle",
			"rabbit",
			"ferret",
			"cockatiel",
			"hedgehog",
			"gecko",
			"cat",
			"dog",
			"parrot",
			"snake",
			"fox",
			"monkey",
			"penguin",
			"panda",
			"koala",
			"wolf",
			"lion",
			"tiger",
			"dragon",
			"unicorn",
			"phoenix",
		]);
		expect(findPet("tiger")?.name).toBe("Protogen");
		expect(findPet("hamster")?.name).toBe("Fennec");
	});
});

describe("petLook", () => {
	/** Ids were kept so stored pets keep working; a name the owner never changed must follow the species. */
	it("gives a pet still called its old species name the new one, and keeps a name its owner chose", () => {
		expect(petLook({ petId: "tiger", name: "Tiger", emoji: "🐯" })).toEqual({ name: "Protogen", emoji: "🤖" });
		expect(petLook({ petId: "tiger", name: "Stripes", emoji: "🐯" })).toEqual({ name: "Stripes", emoji: "🤖" });
		expect(petLook({ petId: "hedgehog", name: "Hyena", emoji: "🐾" })).toEqual({ name: "Bob", emoji: "👽" });
		expect(petLook({ petId: "hedgehog", name: "Hedgehog", emoji: "🦔" })).toEqual({ name: "Bob", emoji: "👽" });
		expect(petLook({ petId: "gone", name: null, emoji: null })).toEqual({ name: "Your pet", emoji: "🐾" });
	});
});

describe("petMeters", () => {
	/** A pet adopted before feeding stamped a date never decayed at all, so it gave its whole effect for nothing. */
	it("counts decay from adoption for a pet never fed or walked", () => {
		const now = Date.now();
		const pet = {
			happiness: 100,
			hunger: 100,
			lastFed: null,
			lastWalked: null,
			purchasedAt: new Date(now - 10 * HOUR),
		};
		expect(petMeters(pet, now)).toEqual({ happiness: 80, hunger: 80 });
	});
});

describe("decayValue", () => {
	const now = Date.now();

	it("leaves the value alone for a pet that has never been interacted with", () => {
		expect(decayValue(80, null, now)).toBe(80);
	});

	/** A pet stored before its dates existed has none, and reading one threw out of the hourly income pass. */
	it("treats a missing or unreadable date as no decay rather than throwing", () => {
		expect(decayValue(80, undefined, now)).toBe(80);
		expect(decayValue(80, new Date("not a date"), now)).toBe(80);
	});

	it("falls two points an hour", () => {
		expect(decayValue(80, new Date(now - 5 * HOUR), now)).toBe(70);
	});

	it("never falls below zero", () => {
		expect(decayValue(10, new Date(now - 500 * HOUR), now)).toBe(0);
	});

	it("never rises above one hundred, even if the clock went backwards", () => {
		expect(decayValue(100, new Date(now + 50 * HOUR), now)).toBe(100);
	});
});

describe("petStatus", () => {
	it("always answers with an emoji", () => {
		for (const [happiness, hunger] of [
			[100, 100],
			[10, 100],
			[100, 10],
			[40, 40],
			[0, 0],
		]) {
			expect(petStatus(happiness!, hunger!).emoji.length).toBeGreaterThan(0);
		}
	});
});
