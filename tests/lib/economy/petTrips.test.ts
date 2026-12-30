import { buttonsOf, idsOf, textOf } from "../../helpers/containers";
import { describeWithMongo } from "../../helpers/mongo";
import petButton from "@buttons/pet";
import { DAY_MS, HOUR_MS, PET_TRIPS } from "@config/constants";
import { Economy, type Pet, type PetTrip } from "@database/models/economy.schema";
import { expectedValue } from "@lib/economy/gathering.util";
import { openTrips, readPetCard, seePetHome, sendPet, walkPet } from "@lib/economy/petActions.util";
import { petCard, tripScreen } from "@lib/economy/petCard.util";
import { haulSize, openPlaces, placeOf, rollTrip, TRIP_PLACES, tripState } from "@lib/economy/petTrips.util";
import { findShopItem } from "@lib/economy/shop.util";
import { createMockClient } from "@tests/helpers/mocks";

const TODAY = Date.UTC(2026, 11, 30);
const NOW = TODAY + 12 * HOUR_MS;
const ago = (hours: number): Date => new Date(NOW - hours * HOUR_MS);
const days = (count: number): number[] => Array.from({ length: count }, (_, day) => TODAY + day * DAY_MS);
const placeCalled = (id: string) => TRIP_PLACES.find((place) => place.id === id)!;
/** The first day from `TODAY` on which a place is open. */
const dayOf = (id: string): number =>
	days(PET_TRIPS.padlockEvery * 6).find((day) => openPlaces(day).some((place) => place.id === id))!;
const trip = (leftAt: Date, welcomed: boolean, place = "town_square"): PetTrip => ({
	leftAt,
	welcomed,
	place,
	strength: 1,
});

describe("the places a pet can go", () => {
	it("are three different ones, the same all day, and never the same three two days running", () => {
		for (const day of days(72)) {
			const open = openPlaces(day).map((place) => place.id);
			expect(new Set(open).size).toBe(3);
			expect(openPlaces(day + DAY_MS - 1).map((place) => place.id)).toEqual(open);
			expect(openPlaces(day + DAY_MS).slice(1)).not.toEqual(openPlaces(day).slice(1));
		}
	});

	it("have padlocks one day in three and mesos on every other", () => {
		const first = days(36).map((day) => openPlaces(day)[0]!.id);
		expect(first.filter((id) => id === "lock_shop")).toHaveLength(12);
		expect(first.filter((id) => id === "town_square")).toHaveLength(24);
		first.forEach((id, day) => {
			if (id === "lock_shop") expect(first[day + 1]).not.toBe("lock_shop");
		});
	});

	it("each come round equally often, also on a padlock day", () => {
		const count = (from: number[]) =>
			TRIP_PLACES.slice(2).map((place) => from.filter((day) => openPlaces(day).includes(place)).length);
		expect(new Set(count(days(36)))).toEqual(new Set([18]));
		const padlockDays = days(36).filter((day) => openPlaces(day)[0]!.id === "lock_shop");
		expect(Math.min(...count(padlockDays))).toBeGreaterThan(0);
	});
});

describe("where a pet's trip has got to", () => {
	it.each([
		["home", null],
		["away", trip(ago(3), false)],
		["back", trip(ago(4), false)],
		["back", trip(ago(24 * 60), false)],
		["resting", trip(ago(12), true)],
		["home", trip(ago(13), true)],
	])("is %s for %j", (kind, stored) => {
		expect(tripState({ trip: stored }, NOW).kind).toBe(kind);
	});
});

describe("what a trip brings", () => {
	it("is more from a rarer pet, and never nothing from a neglected one", () => {
		for (const place of TRIP_PLACES) {
			const sizes = (["Common", "Uncommon", "Rare", "Epic", "Legendary"] as const).map((rarity) => {
				const { sure, chance } = haulSize(place, rarity, 1);
				return sure + chance;
			});
			expect(sizes).toEqual([...new Set(sizes)].sort((a, b) => a - b));
			expect(haulSize(place, "Common", 0.01).sure).toBeGreaterThanOrEqual(1);
		}
		expect(haulSize(placeCalled("town_square"), "Common", 0.5)).toEqual({ sure: 150, chance: 0 });
	});

	it("is the sure amount, and one more only when the chance comes up", () => {
		const rare = { place: "lock_shop", strength: 1 };
		expect(rollTrip(rare, "Rare", () => 0.39).amount).toBe(2);
		expect(rollTrip(rare, "Rare", () => 0.4).amount).toBe(1);
		expect(rollTrip({ place: "woods", strength: 1 }, "Common", () => 0).catches.map((found) => found.id)).toEqual([
			"rabbit",
		]);
	});

	/** A tenth of a casual player's 3,000 a day, and no place that makes the others pointless. */
	it("is worth about as much from every place, and little beside what people earn", () => {
		const each = {
			mesos: 1,
			padlocks: findShopItem("padlock")!.price,
			smoothies: findShopItem("mango_smoothie")!.price,
			hunt: expectedValue("rifle", true),
			fish: expectedValue("carbon", true),
			bait: expectedValue("rod", true) - expectedValue("rod"),
		};
		for (const { haul } of TRIP_PLACES) {
			const { Common, Legendary } = PET_TRIPS.hauls[haul];
			expect([haul, Common * each[haul] < (haul === "padlocks" ? 1_001 : 500)]).toEqual([haul, true]);
			expect([haul, Legendary * each[haul] < 2_001]).toEqual([haul, true]);
		}
		expect(PET_TRIPS.hauls.mesos.Common).toBeLessThanOrEqual(300);
	});

	it("falls back to mesos for a place that no longer exists", () => {
		expect(placeOf({ place: "nowhere" }).id).toBe("town_square");
	});
});

describe("a pet's trips on screen", () => {
	const pet = (stored: PetTrip | null, bars = 100): Pet => ({
		petId: "dog",
		name: null,
		type: "dog",
		emoji: "🐕",
		happiness: bars,
		hunger: bars,
		purchasedAt: ago(0),
		lastFed: null,
		lastWalked: null,
		trip: stored,
	});
	const drawn = (stored: PetTrip | null) => JSON.stringify(petCard(pet(stored), NOW, 100, "1"));

	it("says on the card where it is and offers what can be done", () => {
		expect(drawn(null)).toContain("Send on a trip");
		expect(drawn(trip(ago(1), false, "lock_shop"))).toContain("At **the lock shop** for padlocks");
		expect(drawn(trip(ago(5), false, "lock_shop"))).toContain("See what it brought");
		expect(drawn(trip(ago(5), true))).toContain("Done for today");
	});

	it("offers today's three with what this pet would bring", () => {
		const at = dayOf("lock_shop");
		const screen = tripScreen({ ...pet(null), purchasedAt: new Date(at) }, at, 100, "1");
		expect(textOf(screen)).toContain("**1 padlock**, and a 40% chance of one more");
		expect(idsOf(screen)).toEqual([...openPlaces(at).map((place) => `pet:go:${place.id}:1`), "pet:view:1"]);
	});

	it("sends nobody whose pet is too neglected", () => {
		const screen = tripScreen(pet(null, 10), NOW, 100, "1");
		expect(textOf(screen)).toContain("too neglected");
		expect(buttonsOf(screen).filter((entry) => entry.disabled === true)).toHaveLength(3);
	});
});

describeWithMongo("sending a pet on a trip", () => {
	const GUILD = "900000000000000001";
	const ALICE = "100000000000000001";
	const stored = () => Economy.findOne({ guildId: GUILD, userId: ALICE }).lean();
	const low = () => 0;

	/** A Husky at 85% happy and full, as it stands at `now`. */
	async function husky(now: number, fields: Partial<Pet> = {}): Promise<void> {
		const at = new Date(now);
		await Economy.create({
			guildId: GUILD,
			userId: ALICE,
			wallet: 0,
			pet: {
				petId: "dog",
				name: "Rex",
				type: "dog",
				emoji: "🐕",
				happiness: 85,
				hunger: 100,
				purchasedAt: at,
				lastFed: at,
				lastWalked: at,
				...fields,
			},
		});
	}

	it("brings the padlocks once however often it is pressed, and goes again only the next day", async () => {
		const day = dayOf("lock_shop");
		const back = day + PET_TRIPS.awayMs;
		await husky(day);
		const sent = await Promise.allSettled([1, 2].map(() => sendPet(GUILD, ALICE, "lock_shop", day)));
		expect(sent.filter((press) => press.status === "fulfilled")).toHaveLength(1);
		await expect(seePetHome(GUILD, ALICE, low, back - 1)).rejects.toThrow();

		const presses = await Promise.allSettled([1, 2, 3].map(() => seePetHome(GUILD, ALICE, low, back)));
		expect(presses.filter((press) => press.status === "fulfilled")).toHaveLength(1);
		const after = await stored();
		expect(after?.inventory).toEqual([expect.objectContaining({ itemId: "padlock", quantity: 2 })]);
		expect(after?.pet?.happiness).toBe(100);

		await expect(sendPet(GUILD, ALICE, "lock_shop", back)).rejects.toThrow();
		const tomorrow = day + DAY_MS;
		expect(await sendPet(GUILD, ALICE, "town_square", tomorrow)).toContain("left for **the town square**");
	});

	it("pays mesos and bait, and puts catches in the bag, weeks later if need be", async () => {
		for (const id of ["town_square", "tackle_shop", "harbour"]) {
			const day = dayOf(id);
			await Economy.deleteMany({});
			await husky(day);
			await sendPet(GUILD, ALICE, id, day);
			const told = await seePetHome(GUILD, ALICE, low, day + 21 * DAY_MS);
			expect(told).toContain(`is back from **${placeCalled(id).name}**`);
			const { wallet, bait, bag } = (await stored())!;
			expect([wallet, bait, bag?.[0]?.quantity ?? 0]).toEqual(
				{ town_square: [650, 0, 0], tackle_shop: [0, 11, 0], harbour: [0, 0, 3] }[id],
			);
		}
	});

	it("refuses a place that is closed today and a pet that is too neglected, and sends neither", async () => {
		const day = dayOf("lock_shop");
		await husky(day);
		await expect(sendPet(GUILD, ALICE, "town_square", day)).rejects.toThrow(/not open today/);
		await Economy.updateOne({ guildId: GUILD }, { "pet.hunger": 10 });
		await expect(sendPet(GUILD, ALICE, "lock_shop", day)).rejects.toThrow(/too neglected/);
		expect((await stored())?.pet?.trip).toBeNull();
	});

	it("brings less when it left less well kept, and is not cheered up by going", async () => {
		const day = dayOf("town_square");
		await husky(day, { happiness: 50 });
		await sendPet(GUILD, ALICE, "town_square", day);
		await Economy.updateOne({ guildId: GUILD }, { "pet.hunger": 100 });
		await seePetHome(GUILD, ALICE, low, day + PET_TRIPS.awayMs);
		expect(await stored()).toMatchObject({ wallet: 325, pet: { happiness: 50 } });
	});

	it("cannot be walked while it is out, and says so on its card", async () => {
		const now = Date.now();
		await husky(now);
		await sendPet(GUILD, ALICE, openPlaces(now)[0]!.id, now);
		await expect(walkPet(GUILD, ALICE)).rejects.toThrow(/comes back/);
		expect(JSON.stringify(await readPetCard(GUILD, ALICE))).toContain("Out on a trip");
		expect(JSON.stringify(await openTrips(GUILD, ALICE))).toContain("Out on a trip");
	});

	it("opens the places, sends it and takes what it brought, all in the one message", async () => {
		await husky(Date.now());
		const update = jest.fn((_: unknown) => Promise.resolve());
		const pressed = { guildId: GUILD, user: { id: ALICE }, isButton: () => true, update };
		const press = async (action: string, ...args: string[]): Promise<string> => {
			await petButton.run(pressed as never, { client: createMockClient(), action, args: [...args, ALICE] });
			return JSON.stringify(update.mock.lastCall);
		};
		expect(await press("trip")).toContain("Send here");
		expect(await press("view")).toContain("Send on a trip");
		expect(await press("go", openPlaces(Date.now())[0]!.id)).toContain("left for");
		await Economy.updateOne({ guildId: GUILD }, { "pet.trip.leftAt": new Date(Date.now() - PET_TRIPS.awayMs) });
		expect(await press("trip")).toContain("is back from");
	});
});
