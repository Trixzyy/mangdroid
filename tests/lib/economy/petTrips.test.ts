import { describeWithMongo } from "../../helpers/mongo";
import { HOUR_MS, PET_TRIPS } from "@config/constants";
import { Economy } from "@database/models/economy.schema";
import { readPetCard, tripPet, walkPet } from "@lib/economy/petActions.util";
import { petCard } from "@lib/economy/petCard.util";
import { postcardsFrom, rollTrip, TRIP_PLACES, tripState } from "@lib/economy/petTrips.util";

const NOW = Date.UTC(2026, 11, 30, 12);
const ago = (hours: number): Date => new Date(NOW - hours * HOUR_MS);

describe("where a pet's trip has got to", () => {
	it.each([
		["home", null],
		["away", { leftAt: ago(3), welcomed: false }],
		["back", { leftAt: ago(4), welcomed: false }],
		["back", { leftAt: ago(24 * 60), welcomed: false }],
		["resting", { leftAt: ago(7), welcomed: true }],
		["home", { leftAt: ago(8), welcomed: true }],
	])("is %s for %j", (kind, trip) => {
		expect(tripState({ trip }, NOW).kind).toBe(kind);
	});
});

describe("what a trip brings", () => {
	it("knows a catch and two different cards for every place", () => {
		TRIP_PLACES.forEach((place, index) => {
			const at = (index + 0.5) / TRIP_PLACES.length;
			const find = rollTrip([at, 0, PET_TRIPS.baitChance]);
			expect(find.place).toBe(place);
			expect(find.caught?.id).toBe(place.catchId);
			expect(rollTrip([at, 0.9, 0]).card).not.toBe(find.card);
		});
	});

	it("brings bait, a catch or only the card", () => {
		expect(rollTrip([0, 0, 0])).toMatchObject({ bait: PET_TRIPS.bait, caught: undefined });
		expect(rollTrip([0.999, 0.999, 0.999])).toMatchObject({ bait: 0, caught: undefined });
	});

	it("is worth no more than about 100 mesos", () => {
		const worth = TRIP_PLACES.map((_, index) => rollTrip([(index + 0.5) / TRIP_PLACES.length, 0, 0.5]).caught!.price);
		const mean = worth.reduce((sum, price) => sum + price, 0) / worth.length;
		expect(mean * PET_TRIPS.catchChance).toBeLessThan(100);
	});

	it("leaves out a postcard from a place that no longer exists", () => {
		expect(postcardsFrom(["woods", "nowhere", "beach"]).map((place) => place.id)).toEqual(["beach", "woods"]);
		expect(postcardsFrom(undefined)).toEqual([]);
	});
});

describe("the trip on a pet's card", () => {
	const pet = (trip: { leftAt: Date; welcomed: boolean } | null) => ({
		petId: "dog",
		name: null,
		type: "dog",
		emoji: "🐕",
		happiness: 100,
		hunger: 100,
		purchasedAt: ago(1),
		lastFed: null,
		lastWalked: null,
		trip,
	});
	const drawn = (trip: { leftAt: Date; welcomed: boolean } | null, postcards?: readonly string[]) =>
		JSON.stringify(petCard(pet(trip), NOW, 100, "1", postcards === undefined ? {} : { postcards }));

	it("offers the trip, then the postcard, and lists the ones there are", () => {
		expect(drawn(null)).toContain("Send on a trip");
		expect(drawn({ leftAt: ago(1), welcomed: false })).toContain("Out on a trip");
		expect(drawn({ leftAt: ago(5), welcomed: false }, ["woods"])).toContain("Read its postcard");
		expect(drawn(null, ["woods"])).toContain("**1 of 8** postcards: woods");
	});
});

describeWithMongo("sending a pet on a trip", () => {
	const GUILD = "900000000000000001";
	const ALICE = "100000000000000001";
	const stored = () => Economy.findOne({ guildId: GUILD, userId: ALICE }).lean();
	const rolls = (...values: number[]) => {
		const left = [...values];
		return () => left.shift() ?? 0.5;
	};
	const back = NOW + PET_TRIPS.awayMs;

	beforeEach(async () => {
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
				purchasedAt: ago(1),
				lastFed: ago(0),
				lastWalked: ago(0),
			},
		});
	});

	it("goes out once, comes home once with its card, and rests before the next", async () => {
		expect(await tripPet(GUILD, ALICE, rolls(), NOW)).toContain("is off on a trip");
		await expect(tripPet(GUILD, ALICE, rolls(), NOW + HOUR_MS)).rejects.toThrow(/comes back/);

		const presses = await Promise.allSettled([1, 2, 3].map(() => tripPet(GUILD, ALICE, rolls(0, 0, 0), back)));
		expect(presses.filter((press) => press.status === "fulfilled")).toHaveLength(1);
		const after = await stored();
		expect(after).toMatchObject({ bait: PET_TRIPS.bait, postcards: ["beach"], wallet: 0 });
		expect(after?.pet?.happiness).toBe(100);

		await expect(tripPet(GUILD, ALICE, rolls(), back)).rejects.toThrow(/resting/);
		expect(await tripPet(GUILD, ALICE, rolls(), NOW + PET_TRIPS.everyMs)).toContain("is off on a trip");
	});

	it("puts what it caught in the bag, and keeps the postcard waiting for weeks", async () => {
		await tripPet(GUILD, ALICE, rolls(), NOW);
		const told = await tripPet(GUILD, ALICE, rolls(0, 0, 0.5), NOW + 21 * 24 * HOUR_MS);
		expect(told).toContain("Squid");
		expect((await stored())?.bag).toEqual([expect.objectContaining({ itemId: "squid", quantity: 1 })]);
	});

	it("does not cheer up a pet that left neglected", async () => {
		await Economy.updateOne({ guildId: GUILD }, { "pet.happiness": 40 });
		await tripPet(GUILD, ALICE, rolls(), NOW);
		await tripPet(GUILD, ALICE, rolls(0, 0, 0.9), back);
		expect((await stored())?.pet?.happiness).toBe(40);
	});

	it("cannot be walked while it is out, and says so on its card", async () => {
		await tripPet(GUILD, ALICE, rolls(), Date.now());
		await expect(walkPet(GUILD, ALICE)).rejects.toThrow(/out on a trip/);
		expect(JSON.stringify(await readPetCard(GUILD, ALICE))).toContain("Out on a trip");
	});
});
