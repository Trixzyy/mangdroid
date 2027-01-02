import { type Guild } from "discord.js";
import { DAY_MS, HOUR_MS } from "@config/constants";
import { moneyDay } from "@database/economyBook.util";
import { openedAt } from "@database/repositories/economyOpeningRepository";
import { pulsesSince } from "@database/repositories/economyPulseRepository";
import { accountsForLive, type LiveAccount } from "@database/repositories/economyRepository";
import { heldNow } from "@database/repositories/economySnapshotRepository";
import { decorateRows } from "@lib/economy/boards.util";
import { NO_JOB } from "@lib/economy/economy.constants";
import { findCatch } from "@lib/economy/gathering.util";
import { readMoneyReport } from "@lib/economy/moneyReport.util";
import { findPet } from "@lib/economy/pets.util";
import { businessesWorth } from "@lib/economy/quests.util";
import {
	GROWTH_STEPS,
	type GrowthPoint,
	type GrowthWindow,
	LIVE_ECONOMY,
	type LiveDay,
	type LiveEconomy,
	type LiveFigures,
	type LivePerson,
	type LiveRecord,
	type LiveSource,
	type LiveTally,
	type MoneyReport,
} from "@testify/shared";

/** The live economy page: what a server's members hold at this moment, and how that has grown since it opened. */

const TOP = 10;

const liquidOf = ({ wallet, bank }: LiveAccount): number => wallet + bank;
const propertyOf = ({ house, businesses }: LiveAccount): number => (house?.value ?? 0) + businessesWorth(businesses);
const total = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0);

function medianOf(sorted: readonly number[]): number {
	const middle = Math.floor(sorted.length / 2);
	const upper = sorted[middle] ?? 0;
	return sorted.length % 2 === 1 ? upper : Math.round(((sorted[middle - 1] ?? 0) + upper) / 2);
}

export function liveFigures(accounts: readonly LiveAccount[], held: number, now: number): LiveFigures {
	const richest = accounts.map(liquidOf).sort((one, other) => other - one);
	const liquid = total(richest);
	const activeSince = (ms: number): number =>
		accounts.filter(({ lastActive }) => (lastActive?.getTime() ?? 0) > now - ms).length;
	return {
		wallet: total(accounts.map(({ wallet }) => wallet)),
		bank: total(accounts.map(({ bank }) => bank)),
		held,
		property: total(accounts.map(propertyOf)),
		accounts: accounts.length,
		average: accounts.length === 0 ? 0 : Math.round(liquid / accounts.length),
		median: medianOf(richest),
		topTenShare: liquid <= 0 ? 0 : total(richest.slice(0, TOP)) / liquid,
		activeToday: activeSince(DAY_MS),
		activeWeek: activeSince(7 * DAY_MS),
	};
}

/** How many of each there are, most first. */
function tally(found: readonly { id: string; name: string; count?: number }[]): LiveTally[] {
	const counts = new Map<string, LiveTally>();
	for (const { id, name, count = 1 } of found) {
		const row = counts.get(id) ?? { id, name, count: 0 };
		counts.set(id, { ...row, count: row.count + count });
	}
	return [...counts.values()]
		.filter(({ count }) => count > 0)
		.sort((one, other) => other.count - one.count || one.name.localeCompare(other.name))
		.slice(0, LIVE_ECONOMY.rows);
}

type Breakdowns = Pick<LiveEconomy, "jobs" | "jobless" | "houses" | "businesses" | "pets" | "catches">;

export function liveBreakdowns(accounts: readonly LiveAccount[]): Breakdowns {
	const working = accounts.filter(({ job }) => job !== NO_JOB);
	return {
		jobs: tally(working.map(({ job }) => ({ id: job, name: job }))),
		jobless: accounts.length - working.length,
		houses: tally(accounts.flatMap(({ house }) => (house ? [{ id: house.houseId, name: house.name }] : []))),
		businesses: tally(
			accounts.flatMap(({ businesses }) =>
				(businesses ?? []).map(({ businessId, name }) => ({ id: businessId, name })),
			),
		),
		// By kind, and never by the name its owner gave it.
		pets: tally(
			accounts.flatMap(({ pet }) =>
				typeof pet?.petId === "string" ? [{ id: pet.petId, name: findPet(pet.petId)?.name ?? pet.petId }] : [],
			),
		),
		catches: tally(
			accounts.flatMap(({ catchLog }) =>
				Object.entries(catchLog ?? {}).map(([id, { count }]) => ({ id, name: findCatch(id)?.name ?? id, count })),
			),
		),
	};
}

export function liveRecord(accounts: readonly LiveAccount[]): LiveRecord {
	const sum = (of: (account: LiveAccount) => number | undefined): number =>
		total(accounts.map((account) => of(account) ?? 0));
	return {
		shifts: sum(({ worked }) => worked),
		fishing: sum(({ deeds }) => deeds?.fish),
		hunting: sum(({ deeds }) => deeds?.hunt),
		scouting: sum(({ deeds }) => deeds?.scout),
		catches: sum(({ catchLog }) => total(Object.values(catchLog ?? {}).map(({ count }) => count))),
		quests: sum(({ deeds }) => deeds?.quest),
		achievements: sum(({ achievements }) => achievements?.length),
		robberies: { won: sum((account) => account.robberySuccess), lost: sum((account) => account.robberyFailed) },
		heists: { won: sum((account) => account.heistSuccess), lost: sum((account) => account.heistFailed) },
	};
}

export interface Counted {
	at: number;
	value: number;
}

/** One point for each step of the window, holding the last count made in it; the last step ends now. */
export function growthPoints(counts: readonly Counted[], window: GrowthWindow, now: number): GrowthPoint[] {
	const { points, hours } = GROWTH_STEPS[window];
	const step = hours * HOUR_MS;
	const sorted = [...counts].sort((one, other) => one.at - other.at);
	const line = Array.from({ length: points }, (_, index): GrowthPoint => {
		const end = now - (points - 1 - index) * step;
		const last = sorted.filter(({ at }) => at > end - step && at <= end).at(-1);
		return { at: new Date(end).toISOString(), value: last?.value ?? null };
	});
	const first = line.findIndex(({ value }) => value !== null);
	return first === -1 ? [] : line.slice(first);
}

/** New mesos, mesos gone for good and mesos between members; what only moves to the bot and back is none of them. */
export function liveDays(report: Pick<MoneyReport, "daily">, bySource: boolean): LiveDay[] {
	return report.daily.flatMap(({ day, flows }) => {
		if (flows === null) return [];
		const lines = [...flows.liquid, ...flows.held];
		const sourcesOf = (kind: string, sign: 1 | -1): LiveSource[] =>
			bySource
				? lines
						.filter((line) => line.kind === kind)
						.map(({ source, amount }) => ({ source, amount: sign * amount }))
						.sort((one, other) => other.amount - one.amount)
				: [];
		const of = (kind: string, from = lines): number =>
			total(from.filter((line) => line.kind === kind).map(({ amount }) => amount));
		return [
			{
				day,
				earned: of("created"),
				spent: Math.abs(of("destroyed")),
				between: of(
					"moved",
					flows.liquid.filter(({ amount }) => amount > 0),
				),
				earnedFrom: sourcesOf("created", 1),
				spentOn: sourcesOf("destroyed", -1),
			},
		];
	});
}

async function livePeople(guild: Guild, accounts: readonly LiveAccount[]): Promise<LivePerson[]> {
	const richest = [...accounts]
		.sort((one, other) => liquidOf(other) - liquidOf(one) || one.userId.localeCompare(other.userId))
		.slice(0, LIVE_ECONOMY.people);
	const liquid = total(accounts.map(liquidOf));
	const named = await decorateRows(
		guild,
		richest.map((account) => ({ userId: account.userId, primary: 0, secondary: 0 })),
		1,
	);
	return richest.map((account, index) => ({
		userId: account.userId,
		displayName: named[index]?.displayName ?? account.userId,
		avatarUrl: named[index]?.avatarUrl ?? null,
		inGuild: named[index]?.inGuild ?? false,
		wallet: account.wallet,
		bank: account.bank,
		property: propertyOf(account),
		job: account.job === NO_JOB ? null : account.job,
		share: liquid <= 0 ? 0 : liquidOf(account) / liquid,
	}));
}

/** Hourly counts, the count at the end of each finished day, the empty start after a reset, and this moment. */
function countsOf(
	pulses: readonly { at: Date; liquid: number }[],
	report: MoneyReport,
	opened: Date | null,
	current: Counted,
): Counted[] {
	return [
		...(opened === null ? [] : [{ at: opened.getTime(), value: 0 }]),
		...report.daily.flatMap(({ day, count }) =>
			count === null ? [] : [{ at: Date.parse(day) + DAY_MS, value: count.figures.liquid }],
		),
		...pulses.map(({ at, liquid }) => ({ at: at.getTime(), value: liquid })),
		current,
	];
}

export async function readLiveEconomy(
	guild: Guild,
	window: GrowthWindow,
	now: number = Date.now(),
): Promise<LiveEconomy> {
	const [opened, accounts, held, report] = await Promise.all([
		openedAt(guild.id),
		accountsForLive(guild.id),
		heldNow(guild.id),
		readMoneyReport(guild.id, 30, now),
	]);
	const { points, hours } = GROWTH_STEPS[window];
	// An hour counted before a reset belongs to the economy that ended with it.
	const since = new Date(Math.max(now - points * hours * HOUR_MS, opened?.getTime() ?? 0));
	const enough = accounts.length >= LIVE_ECONOMY.leastAccounts;
	const pulses = enough ? await pulsesSince(guild.id, since) : [];
	const figures = liveFigures(accounts, held, now);

	return {
		window,
		openedOn: opened === null ? null : moneyDay(opened.getTime()),
		now: figures,
		growth: enough
			? growthPoints(countsOf(pulses, report, opened, { at: now, value: figures.wallet + figures.bank }), window, now)
			: [],
		people: await livePeople(guild, accounts),
		...liveBreakdowns(accounts),
		record: liveRecord(accounts),
		daily: liveDays(report, enough),
	};
}
