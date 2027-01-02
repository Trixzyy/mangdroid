import {
	DEFAULT_TUNING,
	GROWTH_STEPS,
	type GrowthWindow,
	type LiveEconomy,
	type LiveSource,
	type LiveTally,
	type LotterySettings,
	type MoneyDaySummary,
	type MoneyReport,
	type MoneyWindow,
	type ServerTuning,
	type ShopRoleList,
	type TreasureSettings,
} from "@testify/shared";

export const tuning: ServerTuning = { ...DEFAULT_TUNING, payRate: 150 };

export const shopRoles: ShopRoleList = {
	roles: [{ roleId: "300000000000000001", name: "Regulars", colour: "#336699", price: 5000, problem: null }],
	canManage: true,
};

export const lotterySettings: LotterySettings = {
	enabled: true,
	frozen: false,
	entryFee: 100,
	basePrizePool: 500,
	maxWinners: 2,
	frequency: "weekly",
	announcementChannelId: "400000000000000001",
	prizePool: 2500,
	ticketsSold: 20,
	entrants: 7,
	nextDrawAt: "2026-08-14T12:00:00.000Z",
	history: [
		{
			at: "2026-08-07T12:00:00.000Z",
			prizePool: 1800,
			tickets: 12,
			winners: [{ userTag: "kate", prizeAmount: 1800 }],
		},
	],
};

export const treasureSettings: TreasureSettings = {
	enabled: true,
	minMessages: 15,
	maxMessages: 50,
	minAmount: 10,
	maxAmount: 500,
	cooldownMs: 300_000,
	configured: true,
};

const DAY_MS = 86_400_000;
/** How far back the made-up server's records go, so the longest window starts with its first count. */
const MONEY_DAYS_KEPT = 60;

/** A server whose books start with the first day, miss one day, and have one that does not match. */
export function moneyReportOver(days: MoneyWindow, newest: string): MoneyReport {
	const end = Date.parse(newest);
	const history: MoneyDaySummary[] = [];
	let figures = { liquid: 3_120_400, held: 18_500, property: 1_040_000 };
	let since: string | null = null;
	for (let index = 0; index < MONEY_DAYS_KEPT; index += 1) {
		const day = new Date(end - (MONEY_DAYS_KEPT - 1 - index) * DAY_MS).toISOString().slice(0, 10);
		if (index === MONEY_DAYS_KEPT - 9) {
			history.push({ day, count: null, flows: null });
			continue;
		}
		const wave = (of: number, size: number): number => Math.round(((index * of) % 11) * size);
		const flows = {
			liquid: [
				{ source: "shift", kind: "created" as const, amount: 21_300 + wave(7, 900) },
				{ source: "item", kind: "destroyed" as const, amount: -(14_200 + wave(3, 1100)) },
				{ source: "daily", kind: "created" as const, amount: 9000 + wave(5, 250) },
				{ source: "house-bought", kind: "property" as const, amount: -(wave(9, 1500) + 900) },
				{ source: "transfer-received", kind: "moved" as const, amount: 5400 + wave(4, 300) },
				{ source: "transfer-sent", kind: "moved" as const, amount: -(5400 + wave(4, 300)) },
				{ source: "heist-stake", kind: "held" as const, amount: -(1500 + wave(6, 200)) },
				{ source: "robbery-fine", kind: "destroyed" as const, amount: -(700 + wave(2, 60)) },
			],
			held: [
				{ source: "heist-stake", kind: "held" as const, amount: 1500 + wave(6, 200) },
				{ source: "heist-lost", kind: "destroyed" as const, amount: -(1300 + wave(8, 210)) },
			],
			property: [{ source: "house-bought", kind: "property" as const, amount: wave(9, 1500) + 900 }],
		};
		const edited = index === MONEY_DAYS_KEPT - 5 ? 5000 : 0;
		const booked = (lines: { amount: number }[]): number => lines.reduce((sum, { amount }) => sum + amount, 0);
		figures = {
			liquid: figures.liquid + booked(flows.liquid) + edited,
			held: figures.held + booked(flows.held),
			property: figures.property + booked(flows.property),
		};
		const comparison =
			since === null ? null : { since, unreconciled: { liquid: edited, held: 0, property: 0 }, undelivered: 0 };
		history.push({ day, flows, count: { day, figures, comparison } });
		since = day;
	}
	return {
		days,
		openedOn: null,
		countedSince: history[0]?.day ?? null,
		latest: history.at(-1)?.count ?? null,
		daily: history.slice(-days),
	};
}

const PLAYERS = [
	["Saffron", "Programmer", 2_400, 41_300, 25_000],
	["Juniper", "Doctor", 1_150, 32_800, 0],
	["Basil", "Delivery Driver", 0, 27_500, 85_000],
	["Clover", "Programmer", 3_020, 19_400, 0],
	["Fennel", null, 810, 9_600, 0],
	["Sorrel", "Ranger", 95, 6_240, 0],
	["Tansy", null, 500, 0, 0],
] as const;

const splitBy = (total: number, parts: Record<string, number>): LiveSource[] =>
	Object.entries(parts).map(([source, part]) => ({ source, amount: Math.round(total * part) }));

export function liveEconomyOver(window: GrowthWindow): LiveEconomy {
	const { points, hours } = GROWTH_STEPS[window];
	const end = Date.parse("2026-12-28T15:20:00.000Z");
	const wallet = PLAYERS.reduce((sum, player) => sum + player[2], 0);
	const bank = PLAYERS.reduce((sum, player) => sum + player[3], 0);
	const liquid = wallet + bank;
	const tally = (rows: Record<string, number>): LiveTally[] =>
		Object.entries(rows).map(([name, count]) => ({ id: name, name, count }));
	return {
		window,
		openedOn: "2026-12-20",
		now: {
			wallet,
			bank,
			held: 2_200,
			property: 110_000,
			accounts: PLAYERS.length,
			average: Math.round(liquid / PLAYERS.length),
			median: 22_420,
			topTenShare: 1,
			activeToday: 5,
			activeWeek: 7,
		},
		growth: Array.from({ length: points }, (_, index) => ({
			at: new Date(end - (points - 1 - index) * hours * 3_600_000).toISOString(),
			value:
				index === 3
					? null
					: Math.round((liquid * (index + 6 + ((index * 5) % 4))) / (points + 5 + (((points - 1) * 5) % 4))),
		})),
		people: PLAYERS.map(([name, job, inWallet, inBank, property], index) => ({
			userId: `20000000000000000${String(index)}`,
			displayName: name,
			avatarUrl: null,
			inGuild: index !== 4,
			wallet: inWallet,
			bank: inBank,
			property,
			job,
			share: (inWallet + inBank) / liquid,
		})),
		jobs: tally({ Programmer: 2, "Delivery Driver": 1, Doctor: 1, Ranger: 1 }),
		jobless: 2,
		houses: tally({ "Small Apartment": 1 }),
		businesses: tally({ "Coffee Shop": 1 }),
		pets: tally({ Lynx: 2, Skunk: 1 }),
		catches: tally({ Sardine: 62, Rabbit: 41, Mackerel: 37, Grayling: 27, Salmon: 24, Tuna: 20, Deer: 18 }),
		record: {
			shifts: 122,
			fishing: 229,
			hunting: 105,
			scouting: 240,
			catches: 376,
			quests: 56,
			achievements: 30,
			robberies: { won: 50, lost: 77 },
			heists: { won: 102, lost: 63 },
		},
		daily: Array.from({ length: 8 }, (_, index) => {
			const earned = 21_000 + ((index * 7) % 5) * 6_400;
			const spent = 14_000 + ((index * 3) % 5) * 5_100;
			return {
				day: `2026-12-${String(20 + index)}`,
				earned,
				spent,
				between: 2_000 + ((index * 2) % 5) * 1_900,
				earnedFrom: splitBy(earned, {
					"catch-sold": 0.26,
					shift: 0.21,
					"heist-won": 0.2,
					"town-contract": 0.12,
					quest: 0.1,
					"scout-trip": 0.06,
					daily: 0.05,
				}),
				spentOn: splitBy(spent, { item: 0.6, "pet-bought": 0.25, "heist-lost": 0.1, "boat-ticket": 0.05 }),
			};
		}),
	};
}
