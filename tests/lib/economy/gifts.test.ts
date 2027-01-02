import {
	GIFT_CHOICES,
	giftFrom,
	giftName,
	giftNamed,
	giftPrice,
	giftSuggestions,
	giftValue,
} from "@lib/economy/gifts.util";
import { petRefund } from "@lib/economy/pets.util";
import { type Gift } from "@testify/shared";

const smoothies = (amount: number): Gift => ({ kind: "item", id: "mango_smoothie", amount });

it("leaves out titles that say somebody did something, and everything that goes on paying", () => {
	const ids = GIFT_CHOICES.map(({ id }) => id);

	expect(ids).toEqual(expect.arrayContaining(["big_spender", "gilded", "phoenix", "mango_smoothie", "golden_mango"]));
	for (const id of ["team_player", "ten_times_round", "fish_whisperer", "starter_rod", "mansion", "coffee_shop"]) {
		expect(ids).not.toContain(id);
	}
});

it("reads back every gift it offers", () => {
	for (const { kind, id } of GIFT_CHOICES) {
		expect(giftFrom(giftValue({ kind, id, amount: 1 }))).toEqual({ kind, id, amount: 1 });
	}
	expect(giftFrom("gift:mesos:mesos:50000")).toEqual({ kind: "mesos", id: "mesos", amount: 50_000 });
});

it.each([
	"Big Spender",
	"a mug",
	"gift:title:team_player:1",
	"gift:pet:fox:2",
	"gift:item:vault_lock:3",
	"gift:item:mango_smoothie:11",
	"gift:mesos:mesos:0",
	"gift:mesos:mesos:99999999",
	"gift:pet:fox:1:1",
])("takes %s for words, not for something to hand over", (typed) => {
	expect(giftFrom(typed)).toBeNull();
});

it("finds a gift by its name or its kind, and reads a number in front as how many", () => {
	expect(giftSuggestions("smooth")).toEqual([smoothies(1)]);
	expect(giftSuggestions("3 smooth")).toEqual([smoothies(3)]);
	expect(giftSuggestions("3 vault")).toEqual([]);
	expect(giftSuggestions("50,000")[0]).toEqual({ kind: "mesos", id: "mesos", amount: 50_000 });
	expect(giftSuggestions("50000 mesos", ["pet"])).toEqual([]);
	expect(giftSuggestions("pet").every(({ kind }) => kind === "pet")).toBe(true);
});

it("names and prices as many as there are", () => {
	expect(giftName(smoothies(3))).toBe("3 × Mango Smoothie");
	expect(giftPrice(smoothies(3))).toBe(3 * giftPrice(smoothies(1)));
	expect(giftPrice({ kind: "item", id: "golden_mango", amount: 1 })).toBe(0);
});

it("pays half back for a pet that was bought and nothing for one that was given", () => {
	expect(petRefund({ petId: "phoenix" })).toBe(500_000);
	expect(petRefund({ petId: "phoenix", gift: true })).toBe(0);
});

it("knows a gift named in full, and nothing less certain", () => {
	const bob = { kind: "pet", id: "hedgehog", amount: 1 };
	for (const typed of ["bob", " Bob ", "pet bob", "Pet: Bob", "bob pet"]) expect(giftNamed(typed)).toEqual(bob);
	expect(giftNamed("3 mango smoothie")).toEqual(smoothies(3));
	expect(giftNamed("3 × Mango Smoothie")).toEqual(smoothies(3));
	expect(giftNamed("50,000 mesos")).toEqual({ kind: "mesos", id: "mesos", amount: 50_000 });

	for (const typed of ["", "bo", "bob the builder", "2 bob", "50000", "mesos", "99 mango smoothie"]) {
		expect(giftNamed(typed)).toBeNull();
	}
	expect(giftNamed("bob", ["title"])).toBeNull();
});
