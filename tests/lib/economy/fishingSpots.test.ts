import { setAccount } from "../../helpers/economyAccount";
import { describeWithMongo } from "../../helpers/mongo";
import { FISHING_SPOTS } from "@config/constants";
import { findAccount, getOrCreateAccount } from "@database/repositories/economyRepository";
import { CATCH_SETS, collectionLuck, logNews } from "@lib/economy/collection.util";
import { collectionScreen } from "@lib/economy/collectionScreen.util";
import { dayPart, fishOf, SPOTS, spotOf, spotRows } from "@lib/economy/fishingSpots.util";
import { chooseSpot, gather, gatherText, takeBoat } from "@lib/economy/gatherActions.util";
import { CATCHES, expectedValue, findCatch, rollCatch, rowsOf } from "@lib/economy/gathering.util";
import { spotScreen } from "@lib/economy/spotScreen.util";
import { buttonsOf, componentCount, duplicateIds, textOf } from "@tests/helpers/containers";

const GUILD = "900000000000000002";
const ALICE = "100000000000000002";
const at = (hour: number): number => Date.UTC(2026, 11, 8, hour);
const DAY = 24 * 3_600_000;
const HOURS = [2, 7, 13, 19, 23];
const [PIER, POND] = SPOTS as [(typeof SPOTS)[0], (typeof SPOTS)[0]];

describe("the fishing spots", () => {
	/** Choosing where to fish must never be choosing what to earn. */
	it.each(["rod", "carbon"] as const)(
		"pay the same on average as the pier with the %s, at any hour, with bait and with luck",
		(table) => {
			for (const spot of SPOTS) {
				for (const hour of HOURS) {
					const rows = spotRows(spot, table, at(hour));
					expect(rows.reduce((sum, row) => sum + row.weight, 0)).toBe(100);
					for (const [baited, luck, within] of [
						[false, 0, 0.01],
						[true, 0, 0.01],
						[false, 10, 0.03],
					] as const) {
						const pier = expectedValue(table, baited, luck);
						expect(Math.abs(expectedValue(rows, baited, luck) / pier - 1)).toBeLessThan(within);
					}
				}
			}
		},
	);

	it("have as much junk as each other, so bait is worth the same everywhere", () => {
		for (const table of ["rod", "carbon"] as const) {
			const junk = (rows: typeof PIER.rows.rod) =>
				rows.filter((row) => findCatch(row.id)?.rarity === "junk").reduce((sum, row) => sum + row.weight, 0);
			for (const spot of SPOTS) expect(junk(spot.rows[table])).toBe(junk(PIER.rows[table]));
		}
	});

	it("change one fish with the time of day, for one of the same price and rarity", () => {
		for (const { visitors } of SPOTS) {
			for (const id of Object.values(visitors?.at ?? {})) {
				const { price, rarity } = findCatch(id)!;
				expect({ price, rarity }).toEqual({
					price: findCatch(visitors!.usual)!.price,
					rarity: findCatch(visitors!.usual)!.rarity,
				});
			}
		}
		// Within the visitor's own twelve in a hundred.
		const slot = 0.88;
		expect([7, 13, 23].map((hour) => rollCatch(spotRows(POND, "rod", at(hour)), slot).id)).toEqual([
			"rudd",
			"tench",
			"eel",
		]);
	});

	it("tell the time by one clock, over midnight too", () => {
		expect(HOURS.map((hour) => dayPart(at(hour)).part)).toEqual(["night", "morning", "day", "evening", "night"]);
		expect(dayPart(at(2)).until).toBe(at(5));
		expect(dayPart(at(23)).until).toBe(at(5) + DAY);
		expect(dayPart(at(11)).until).toBe(at(17));
	});

	it("have every fish somewhere, and give away no fish that cannot be caught", () => {
		const caught = SPOTS.flatMap((spot) =>
			HOURS.flatMap((hour) => rowsOf(spotRows(spot, "carbon", at(hour))).map((row) => row.id)),
		);
		const cm = CATCHES.filter((entry) => entry.unit === "cm" && entry.id !== "broken_antler").map((entry) => entry.id);
		expect([...new Set(caught)].sort()).toEqual(cm.sort());
		expect(CATCH_SETS.find((set) => set.id === "spots")!.ids).toHaveLength(SPOTS.slice(1).flatMap(fishOf).length);
	});

	it("leave a finished Fishing collection finished, and finish their own set with no luck", () => {
		const pier = Object.fromEntries(fishOf(PIER).map((id) => [id, { count: 1, best: 1 }]));
		expect(collectionLuck(pier)).toBe(4);
		const spots = CATCH_SETS.find((set) => set.id === "spots")!.ids;
		const nearly = Object.fromEntries(spots.slice(1).map((id) => [id, { count: 1, best: 1 }]));
		expect(logNews(nearly, spots[0]!, 5).finished).toMatchObject({ id: "spots", luck: 0 });
		expect(collectionLuck({ ...pier, ...nearly, [spots[0]!]: { count: 1, best: 1 } })).toBe(4);
	});

	it("come back to the pier when the boat ticket has run out", () => {
		expect(spotOf({}, at(12)).id).toBe("pier");
		expect(spotOf({ fishSpot: "sea", boatUntil: new Date(at(13)) }, at(12)).id).toBe("sea");
		expect(spotOf({ fishSpot: "sea", boatUntil: new Date(at(11)) }, at(12)).id).toBe("pier");
		expect(spotOf({ fishSpot: "gone" }, at(12)).id).toBe("pier");
	});
});

describe("the screens", () => {
	const all = Object.fromEntries(CATCHES.map((entry) => [entry.id, { count: 1_234, best: entry.size[1] }]));

	it("offer a ticket until there is one, and name only the fish already caught", () => {
		const none = spotScreen({ catchLog: { perch: { count: 1, best: 20 } } }, ALICE, at(12));
		expect(textOf(none)).toContain("Biting now: Perch, 3 you have not caught yet");
		expect(buttonsOf(none).map((entry) => entry.label)).toEqual([
			"You are here",
			"Fish here",
			"Fish here",
			"Buy a ticket",
			"Cast",
			"Collection",
		]);
		expect(duplicateIds(none)).toEqual([]);

		const sailing = spotScreen({ fishSpot: "sea", boatUntil: new Date(at(20)) }, ALICE, at(12));
		expect(
			buttonsOf(sailing)
				.map((entry) => entry.label)
				.slice(0, 4),
		).toEqual(["Fish here", "Fish here", "Fish here", "You are here"]);
	});

	/** Discord refuses a message with more than 4,000 characters of text or 40 components. */
	it("fit in one message with every fish caught", () => {
		for (const screen of [
			collectionScreen({ catchLog: all, luckBoost: null }, ALICE),
			collectionScreen({ catchLog: {}, luckBoost: null }, ALICE),
			spotScreen({ catchLog: all, fishSpot: "sea", boatUntil: new Date(at(20)) }, ALICE, at(12), "x".repeat(600)),
		]) {
			expect(textOf(screen).length).toBeLessThan(4_000);
			expect(componentCount(screen)).toBeLessThanOrEqual(40);
		}
	});
});

describeWithMongo("going out to sea", () => {
	const NOW = at(12);
	const account = async () => (await findAccount(GUILD, ALICE))!;
	const rod = { itemId: "fishing_rod", name: "Fishing Rod", emoji: "🎣", quantity: 1, purchasedAt: new Date(0) };

	it("sells one ticket to two presses, takes them out, and lets them go back within the day", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await setAccount(GUILD, ALICE, { wallet: 5_000 });
		const pressed = await Promise.allSettled([takeBoat(GUILD, ALICE, NOW), takeBoat(GUILD, ALICE, NOW)]);

		expect(pressed.map((entry) => entry.status).sort()).toEqual(["fulfilled", "rejected"]);
		expect(await account()).toMatchObject({ wallet: 5_000 - FISHING_SPOTS.boatTicket, fishSpot: "sea" });
		await chooseSpot(GUILD, ALICE, "pond", NOW);
		expect((await chooseSpot(GUILD, ALICE, "sea", NOW + DAY - 1)).id).toBe("sea");
		await expect(chooseSpot(GUILD, ALICE, "sea", NOW + DAY)).rejects.toThrow(/boat ticket/);
	});

	it("sells nothing to an empty wallet, and knows no spot that is not on the map", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await setAccount(GUILD, ALICE, { wallet: 100 });
		await expect(takeBoat(GUILD, ALICE, NOW)).rejects.toThrow(/1,400/);
		await expect(chooseSpot(GUILD, ALICE, "sea", NOW)).rejects.toThrow(/boat ticket/);
		await expect(chooseSpot(GUILD, ALICE, "bathtub", NOW)).rejects.toThrow(/no fishing/);
		expect(await account()).toMatchObject({ wallet: 100 });
	});

	it("casts where they chose, and says so when the ticket has run out", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await setAccount(GUILD, ALICE, { inventory: [rod], fishSpot: "pond" });
		const pond = await gather(GUILD, ALICE, "fish", () => 0.4, NOW);
		expect(pond.caught.id).toBe("perch");
		expect(gatherText(pond, 100)).toContain("You caught **Perch** (common) at the pond");

		await setAccount(GUILD, ALICE, { fishSpot: "sea", boatUntil: new Date(NOW - 1), lastFished: null });
		const ashore = await gather(GUILD, ALICE, "fish", () => 0.4, NOW);
		expect(ashore.spot?.id).toBe("pier");
		expect(gatherText(ashore, 100)).toContain("Your boat ticket ran out");
	});
});
