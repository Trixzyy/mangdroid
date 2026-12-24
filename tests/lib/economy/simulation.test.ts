import { DAY_MS, ECONOMY, GOAL, LUCK, PLANTATION } from "@config/constants";
import { CATCH_SETS } from "@lib/economy/collection.util";
import { COSMETICS } from "@lib/economy/cosmetics.util";
import {
	findPlace,
	type LootTable,
	rollCatch,
	scoutOffer,
	scoutOutcome,
	type ScoutRisk,
	TOOLS,
} from "@lib/economy/gathering.util";
import { targetAfter } from "@lib/economy/goal.util";
import { luckOf } from "@lib/economy/luck.util";
import { gearFor } from "@lib/economy/petEffects.util";
import { haulOf, visitKind } from "@lib/economy/plantation.util";
import {
	begPay,
	dailyPay,
	earnsPassively,
	heistChance,
	heistMultiplier,
	jobLevelFor,
	shiftPay,
} from "@lib/economy/rewards.util";
import { BUSINESSES, findJob, findShopItem, HOUSES } from "@lib/economy/shop.util";

/** A seeded random source, so the run is the same on every machine. */
function seeded(seed: number): () => number {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
	};
}

type Kind = "active" | "casual" | "quitter";
type Source = "daily" | "work" | "beg" | "heist" | "passive" | "gather" | "tools" | "plantation" | "goal" | "looks";

interface Player {
	kind: Kind;
	wallet: number;
	streak: number;
	shifts: number;
	level: number;
	job: string;
	house: number | null;
	businesses: number[];
	stopsOn: number;
	lastActive: number | null;
	/** Uses left on each tool in hand. */
	tools: Partial<Record<LootTable, number>>;
	/** Casts left on a drink, and how much luck it adds. */
	drink: { luck: number; left: number };
	/** Titles and styles bought so far, and trips towards this week's goal. */
	looks: number;
	trips: number;
	/** Coins spent on property, so wealth counts what was bought as well as what is held. */
	spent: number;
}

const nothing = (): Record<Source, number> => ({
	daily: 0,
	work: 0,
	beg: 0,
	heist: 0,
	passive: 0,
	gather: 0,
	tools: 0,
	plantation: 0,
	goal: 0,
	looks: 0,
});

const COLLECTION_LUCK = CATCH_SETS.reduce((sum, set) => sum + set.luck, 0);
const PLAYERS = 500;
const DAYS = 90;
const HEIST_STAKE = 5_000;
const HEIST_CREW = 4;
const PROPERTIES = [
	...HOUSES.map((house) => ({ kind: "house" as const, index: HOUSES.indexOf(house), price: house.price })),
	...BUSINESSES.map((business) => ({
		kind: "business" as const,
		index: BUSINESSES.indexOf(business),
		price: business.price,
	})),
].sort((a, b) => a.price - b.price);

function hourlyIncome(player: Player): number {
	const house = player.house === null ? 0 : HOUSES[player.house]!.income;
	return house + player.businesses.reduce((sum, index) => sum + BUSINESSES[index]!.income, 0);
}

/** Buys the cheapest property not owned yet whenever it leaves a cushion, as most players do. */
function shop(player: Player): void {
	for (const property of PROPERTIES) {
		const owned = property.kind === "house" ? player.house !== null : player.businesses.includes(property.index);
		if (owned || player.wallet < property.price * 1.2) continue;
		player.wallet -= property.price;
		player.spent += property.price;
		if (property.kind === "house") player.house = property.index;
		else player.businesses.push(property.index);
		return;
	}
}

const LOOKS = COSMETICS.flatMap((cosmetic) => cosmetic.price ?? []).sort((a, b) => a - b);

/** Buys the next title or style once it is small change, as somebody saving for property would. */
function buyLook(player: Player, pay: Pay): void {
	const price = LOOKS[player.looks];
	if (price === undefined || player.wallet < price * 4) return;
	pay("looks", -price);
	player.looks += 1;
}

/** Trips a day: a very active player's fill eight hours online, a casual one's two short visits. */
const TRIPS: Record<"active" | "casual", { fish: number; hunt: number; scout: number }> = {
	active: { fish: 32, hunt: 16, scout: 24 },
	casual: { fish: 4, hunt: 2, scout: 4 },
};

/** One table for each activity: the best tool in hand, bought again once it breaks and there is money for it. */
function toolInHand(player: Player, tables: readonly LootTable[], pay: Pay): LootTable | null {
	const held = tables.find((table) => (player.tools[table] ?? 0) > 0);
	if (held !== undefined) return held;
	for (const table of tables) {
		const tool = TOOLS.find((entry) => entry.table === table)!;
		const price = findShopItem(tool.itemId)!.price;
		if (player.wallet < price * 1.2) continue;
		pay("tools", -price);
		player.tools[table] = tool.uses;
		return table;
	}
	return null;
}

type Pay = (source: Source, amount: number) => void;

function cast(player: Player, tables: readonly LootTable[], pay: Pay, roll: () => number, additions: boolean): void {
	const table = toolInHand(player, tables, pay);
	if (table === null) return;
	player.tools[table] = (player.tools[table] ?? 0) - 1;

	// Everybody drinks smoothies all the time and has every collection finished, which is the most luck there is.
	if (additions && player.drink.left === 0 && player.wallet >= LUCK.smoothie.price) {
		pay("tools", -LUCK.smoothie.price);
		player.drink = { luck: LUCK.smoothie.luck, left: LUCK.smoothie.uses };
	}
	const drinking = player.drink.left > 0;
	if (drinking) player.drink.left -= 1;
	pay(
		"gather",
		rollCatch(table, roll(), false, luckOf(drinking ? player.drink.luck : 0, additions ? COLLECTION_LUCK : 0)).price,
	);
}

/** One scouting trip through the real offer and the real odds; anybody offered the plantation goes. */
function scout(player: Player, world: { stash: number }, pay: Pay, roll: () => number, additions: boolean): void {
	const places = scoutOffer(roll);
	const place = (additions ? places.find((entry) => entry.risk === "secret") : undefined) ?? places[0]!;
	if (place.risk !== "secret") {
		pay("gather", scoutOutcome(findPlace(place.id)!.risk as ScoutRisk, [roll(), roll(), roll()], 100).coins);
		return;
	}
	const kind = visitKind(roll());
	if (kind === "robbed") {
		const taken = Math.min(PLANTATION.takeCap, Math.floor(player.wallet * PLANTATION.takeShare));
		pay("plantation", -taken);
		world.stash += taken;
		return;
	}
	if (kind === "stash" && world.stash >= PLANTATION.stashFloor) {
		const found = Math.min(PLANTATION.findCap, Math.floor(world.stash * PLANTATION.findShare));
		world.stash -= found;
		pay("plantation", found);
	} else {
		pay("plantation", haulOf(roll(), 100));
	}
	if (kind === "stash") player.drink = { luck: LUCK.goldenMango.luck, left: LUCK.goldenMango.uses };
}

/**
 * `additions` is everything phase 4 put on top: luck, the plantation, gear, the weekly goal and what they cost. `looks`
 * has everybody buying titles and styles too; it is off by default, since a sink nobody has to use must not be what
 * keeps the limits.
 */
function simulate({ additions = true, looks = false, players: count = PLAYERS } = {}) {
	const roll = seeded(7);
	const players: Player[] = Array.from({ length: count }, (_, index) => {
		const kind: Kind = index < count * 0.2 ? "active" : index < count * 0.7 ? "casual" : "quitter";
		return {
			kind,
			wallet: ECONOMY.startingWallet,
			streak: 0,
			shifts: 0,
			level: 0,
			job: kind === "active" ? "delivery_driver" : "cashier",
			house: null,
			businesses: [],
			stopsOn: kind === "quitter" ? 1 + Math.floor(roll() * 30) : DAYS + 1,
			lastActive: null,
			tools: {},
			drink: { luck: 0, left: 0 },
			looks: 0,
			trips: 0,
			spent: 0,
		};
	});
	const earned: Record<Kind, Record<Source, number>> = {
		active: nothing(),
		casual: nothing(),
		quitter: nothing(),
	};
	const world = { stash: 0, trips: 0, target: targetAfter(0) };
	const goals: { trips: number; target: number }[] = [];
	const stashes: number[] = [];
	const supply: number[] = [];
	const casualWealthOnDay30: number[] = [];

	for (let day = 1; day <= DAYS; day += 1) {
		const now = day * DAY_MS;
		for (const player of players) {
			const pay = (source: Source, amount: number) => {
				player.wallet += amount;
				earned[player.kind][source] += amount;
			};
			// Passive income for the day just gone, which only lands within a day of the last command.
			if (earnsPassively(player.lastActive === null ? null : new Date(player.lastActive), now - 1)) {
				pay("passive", hourlyIncome(player) * 24);
			}
			if (day >= player.stopsOn) continue;
			player.lastActive = now;

			player.streak = Math.min(ECONOMY.dailyStreakCap, player.streak + 1);
			pay("daily", dailyPay(player.streak, 100));

			const active = player.kind === "active";
			for (let shift = 0; shift < (active ? 3 : 2); shift += 1) {
				pay("work", shiftPay(findJob(player.job)!.basePay, player.level, 100).pay);
				player.shifts += 1;
				player.level = jobLevelFor(player.shifts, player.level);
			}
			for (let beg = 0; beg < (active ? 48 : 2); beg += 1) {
				pay("beg", begPay(player.wallet + player.spent, roll(), 100));
			}
			const trips = TRIPS[active ? "active" : "casual"];
			for (let trip = 0; trip < trips.fish; trip += 1) cast(player, ["carbon", "rod"], pay, roll, additions);
			for (let trip = 0; trip < trips.hunt; trip += 1) cast(player, ["rifle"], pay, roll, additions);
			for (let trip = 0; trip < trips.scout; trip += 1) scout(player, world, pay, roll, additions);
			player.trips += trips.fish + trips.hunt + trips.scout;
			world.trips += trips.fish + trips.hunt + trips.scout;
			if (looks) buyLook(player, pay);
			if (active) {
				for (let heist = 0; heist < 2 && player.wallet >= HEIST_STAKE; heist += 1) {
					// The crew buys gear for every heist, and each of them pays a share of it.
					const gear = additions ? gearFor(heistChance(HEIST_CREW), HEIST_STAKE, HEIST_CREW) : { bonus: 0, price: 0 };
					pay("heist", -Math.ceil(gear.price / HEIST_CREW));
					const won = roll() < heistChance(HEIST_CREW) + gear.bonus;
					pay("heist", won ? Math.floor(HEIST_STAKE * heistMultiplier(roll())) - HEIST_STAKE : -HEIST_STAKE);
				}
			}
			shop(player);
		}
		if (day % 7 === 0) {
			goals.push({ trips: world.trips, target: world.target });
			for (const player of players) {
				if (additions && world.trips >= world.target && player.trips >= GOAL.minTrips) {
					player.wallet += GOAL.reward;
					earned[player.kind].goal += GOAL.reward;
				}
				player.trips = 0;
			}
			world.target = targetAfter(world.trips);
			world.trips = 0;
		}
		// Wealth counts property bought as well as coins held, so a purchase is not read as the economy shrinking.
		supply.push(players.reduce((sum, player) => sum + player.wallet + player.spent, 0));
		stashes.push(world.stash);
		if (day === 30) {
			for (const player of players) {
				if (player.kind === "casual") casualWealthOnDay30.push(player.wallet + player.spent);
			}
		}
	}
	return { players, earned, supply, casualWealthOnDay30, stashes, goals };
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** 500 players over 90 days through the real reward rules: the guard against the economy inflating away again. */
describe("the economy over 90 days", () => {
	const run = simulate();
	const before = simulate({ additions: false });

	it("lets the median casual player afford the Small Apartment by day 30", () => {
		expect(median(run.casualWealthOnDay30)).toBeGreaterThanOrEqual(HOUSES[0]!.price);
	});

	/**
	 * Property reinvested pays back in 17 to 25 days, which compounds until the ladder runs out; prestige is the sink
	 * after. Gathering brings the peak forward to day 31, at 6.2% before anything here was added to it.
	 */
	it("grows the money supply by under 6.5% on any day after the first month, and under 4% a day over the last", () => {
		const growth = run.supply.slice(30).map((today, index) => today / run.supply[29 + index]! - 1);
		const lastMonth = growth.slice(-30);

		expect(Math.max(...growth)).toBeLessThan(0.065);
		expect(lastMonth.reduce((sum, value) => sum + value, 0) / lastMonth.length).toBeLessThan(0.04);
	});

	it("leaves the richest 1% holding under half of all money", () => {
		const wealth = run.players.map((player) => player.wallet + player.spent).sort((a, b) => b - a);
		const top = wealth.slice(0, PLAYERS / 100).reduce((sum, value) => sum + value, 0);

		expect(top / wealth.reduce((sum, value) => sum + value, 0)).toBeLessThan(0.5);
	});

	/** Begging used to be an active player's best income; work and property should now carry them. */
	it("keeps begging a minor share of an active player's income, and heists close to even", () => {
		const active = run.earned.active;
		const total = Object.values(active).reduce((sum, value) => sum + value, 0);

		expect(active.beg / total).toBeLessThan(0.15);
		expect(Math.abs(active.heist) / total).toBeLessThan(0.1);
	});

	it("makes gathering a living without making it the whole economy", () => {
		const active = run.earned.active;
		const total = Object.values(active).reduce((sum, value) => sum + value, 0);
		const share = (active.gather + active.tools) / total;

		expect(active.tools).toBeLessThan(0);
		expect(share).toBeGreaterThan(0.1);
		expect(share).toBeLessThan(0.6);
	});

	/** About 31 mesos a trip was the budget, which is well under a tenth of what an active player makes. */
	it("keeps the plantation a treat: under a tenth of an active player's income, stash and robberies included", () => {
		const active = run.earned.active;
		const total = Object.values(active).reduce((sum, value) => sum + value, 0);

		expect(active.plantation).toBeGreaterThan(0);
		expect(active.plantation / total).toBeLessThan(0.1);
	});

	/** The stash is only what Mango took, so it must neither run away nor go below nothing. */
	it("keeps Mango's Stash from piling up", () => {
		expect(Math.min(...run.stashes)).toBeGreaterThanOrEqual(0);
		expect(Math.max(...run.stashes.slice(30))).toBeLessThan(run.supply.at(-1)! * 0.01);
	});

	/** A shared treat: small beside what the same people earn, and out of reach of a server that stopped trying. */
	it("pays the weekly goal as a small extra, and reaches it only while the server keeps up", () => {
		const casual = run.earned.casual;
		const total = Object.values(casual).reduce((sum, value) => sum + value, 0);

		expect(casual.goal).toBeGreaterThan(0);
		expect(casual.goal / total).toBeLessThan(0.05);
		expect(run.goals[0]!.trips).toBeGreaterThanOrEqual(run.goals[0]!.target);
		expect(run.goals.some((goal) => goal.trips < goal.target)).toBe(true);
	});

	it("takes money out through titles and styles, more than the goal puts in", () => {
		const { earned } = simulate({ looks: true, players: 50 });
		const sum = (source: Source): number => earned.active[source] + earned.casual[source] + earned.quitter[source];

		expect(sum("goal")).toBeGreaterThan(0);
		expect(sum("looks") + sum("goal")).toBeLessThan(0);
	});

	/** Luck and the plantation should be felt by whoever meets them, not by the whole server's prices. */
	it("ends within 5% of the money there would have been without luck, the plantation and the goal", () => {
		expect(run.supply.at(-1)! / before.supply.at(-1)!).toBeLessThan(1.05);
	});
});
