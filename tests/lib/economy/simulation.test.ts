import { DAY_MS, ECONOMY } from "@config/constants";
import {
	begPay,
	dailyPay,
	earnsPassively,
	heistChance,
	heistMultiplier,
	jobLevelFor,
	shiftPay,
} from "@lib/economy/rewards.util";
import { BUSINESSES, findJob, HOUSES } from "@lib/economy/shop.util";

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
type Source = "daily" | "work" | "beg" | "heist" | "passive";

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
	/** Coins spent on property, so wealth counts what was bought as well as what is held. */
	spent: number;
}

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

function simulate() {
	const roll = seeded(7);
	const players: Player[] = Array.from({ length: PLAYERS }, (_, index) => {
		const kind: Kind = index < PLAYERS * 0.2 ? "active" : index < PLAYERS * 0.7 ? "casual" : "quitter";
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
			spent: 0,
		};
	});
	const earned: Record<Kind, Record<Source, number>> = {
		active: { daily: 0, work: 0, beg: 0, heist: 0, passive: 0 },
		casual: { daily: 0, work: 0, beg: 0, heist: 0, passive: 0 },
		quitter: { daily: 0, work: 0, beg: 0, heist: 0, passive: 0 },
	};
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
			if (active) {
				for (let heist = 0; heist < 2 && player.wallet >= HEIST_STAKE; heist += 1) {
					const won = roll() < heistChance(HEIST_CREW);
					pay("heist", won ? Math.floor(HEIST_STAKE * heistMultiplier(roll())) - HEIST_STAKE : -HEIST_STAKE);
				}
			}
			shop(player);
		}
		// Wealth counts property bought as well as coins held, so a purchase is not read as the economy shrinking.
		supply.push(players.reduce((sum, player) => sum + player.wallet + player.spent, 0));
		if (day === 30) {
			for (const player of players) {
				if (player.kind === "casual") casualWealthOnDay30.push(player.wallet + player.spent);
			}
		}
	}
	return { players, earned, supply, casualWealthOnDay30 };
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** 500 players over 90 days through the real reward rules: the guard against the economy inflating away again. */
describe("the economy over 90 days", () => {
	const run = simulate();

	it("lets the median casual player afford the Small Apartment by day 30", () => {
		expect(median(run.casualWealthOnDay30)).toBeGreaterThanOrEqual(HOUSES[0]!.price);
	});

	/** Property reinvested pays back in 17 to 25 days, which compounds until the ladder runs out; prestige is the sink after. */
	it("grows the money supply by under 6% on any day after the first month, and under 4% a day over the last", () => {
		const growth = run.supply.slice(30).map((today, index) => today / run.supply[29 + index]! - 1);
		const lastMonth = growth.slice(-30);

		expect(Math.max(...growth)).toBeLessThan(0.06);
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
});
