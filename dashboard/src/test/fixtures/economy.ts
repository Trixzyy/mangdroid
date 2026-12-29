import {
	DEFAULT_TUNING,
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
		countedSince: history[0]?.day ?? null,
		latest: history.at(-1)?.count ?? null,
		daily: history.slice(-days),
	};
}
