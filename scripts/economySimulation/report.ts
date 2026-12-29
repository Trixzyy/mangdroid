import { type PlayingGroup, POPULATION } from "./people";
import { coffeeFor, FACILITY_PRICES, PROFESSIONS, RULES, type RulesName, type Step } from "./rules";
import { calibrate, countShifts, type Habit, HABITS, type ShiftCount } from "./schedule";
import { type Result, simulate } from "./simulate";
import { shiftPay } from "@lib/economy/rewards.util";

/** Turns many simulated servers into the tables of the economy report. */

export const SEEDS = 60;
const WAIT = 180;

export function percentile(values: readonly number[], share: number): number {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0;
}

const middle = (values: readonly number[]): number => percentile(values, 0.5);
const whole = (value: number): string => Math.round(value).toLocaleString("en-GB");
const millions = (value: number): string => `${(value / 1_000_000).toFixed(1)}M`;
const percent = (value: number): string => `${Math.round(value * 100)}%`;
const signed = (value: number): string => `${value > 0 ? "+" : ""}${percent(value)}`;

/** The middle value, then the range that holds the middle 80% of the servers. */
function range(values: readonly number[], show: (value: number) => string): string {
	return `${show(middle(values))} (${show(percentile(values, 0.1))} to ${show(percentile(values, 0.9))})`;
}

function table(head: string[], rows: string[][]): string {
	return [head, head.map(() => "---"), ...rows].map((cells) => `| ${cells.join(" | ")} |`).join("\n");
}

export function runAll(names: readonly RulesName[], seeds: number, days: number): Record<string, Result[]> {
	return Object.fromEntries(
		names.map((name) => [
			name,
			Array.from({ length: seeds }, (_, index) => simulate(RULES[name], { seed: index + 1, days })),
		]),
	);
}

function wealthTable(runs: Record<string, Result[]>, names: readonly RulesName[], days: readonly number[]): string {
	const against = runs.today!;
	return table(
		["Rules", ...days.flatMap((day) => [`Supply, day ${day}`, "Same seeds, against today", "Top 10% hold"])],
		names.map((name) => [
			RULES[name].name,
			...days.flatMap((day) => {
				const now = runs[name]!.map((run) => run.at[day]!);
				const change = now.map((snap, index) => snap.supply / against[index]!.at[day]!.supply - 1);
				return [
					range(
						now.map((snap) => snap.supply),
						millions,
					),
					name === "today" ? "" : range(change, signed),
					range(
						now.map((snap) => snap.top10),
						percent,
					),
				];
			}),
		]),
	);
}

function middleTable(runs: Record<string, Result[]>, names: readonly RulesName[], days: readonly number[]): string {
	const groups: PlayingGroup[] = ["heavy", "regular", "occasional"];
	return table(
		["Rules", ...days.flatMap((day) => groups.map((group) => `Middle ${group}, day ${day}`))],
		names.map((name) => [
			RULES[name].name,
			...days.flatMap((day) =>
				groups.map((group) => whole(middle(runs[name]!.map((run) => run.at[day]!.middle[group])))),
			),
		]),
	);
}

function prestigeTable(runs: Record<string, Result[]>, names: readonly RulesName[]): string {
	const never = Number.MAX_SAFE_INTEGER;
	const day = (value: number): string => (value === never ? "not reached" : whole(value));
	return table(
		["Rules", "Middle heavy player can prestige on day", "Middle regular player", "Prestiges on a server"],
		names.map((name) => [
			RULES[name].name,
			range(
				runs[name]!.map((run) => run.firstPrestige.heavy ?? never),
				day,
			),
			range(
				runs[name]!.map((run) => run.firstPrestige.regular ?? never),
				day,
			),
			range(
				runs[name]!.map((run) => run.prestiges),
				whole,
			),
		]),
	);
}

const HABIT_CASES: { name: string; group: PlayingGroup; habit: Omit<Habit, "visits"> }[] = [
	{ name: "Heavy, as in the model (14 h, half come back on purpose)", group: "heavy", habit: HABITS.heavy },
	{ name: "Heavy, short day (10 h)", group: "heavy", habit: { ...HABITS.heavy, window: 600 } },
	{ name: "Heavy, only drops by", group: "heavy", habit: { ...HABITS.heavy, returns: 0 } },
	{
		name: "Heavy, returns 15 min after each wait",
		group: "heavy",
		habit: { ...HABITS.heavy, returns: 0.9, lateness: 15 },
	},
	{
		name: "Heavy, almost on the dot, 18 h",
		group: "heavy",
		habit: { window: 1080, returns: 0.9, lateness: 5 },
	},
	{ name: "Regular, as in the model (11 h)", group: "regular", habit: HABITS.regular },
	{ name: "Occasional, as in the model (6 h)", group: "occasional", habit: HABITS.occasional },
];

/** What a level 10 Doctor's shift pays, before a pet or a prestige. */
export const TOP_SHIFT = shiftPay(PROFESSIONS.doctor.pay, 10, 100).pay;

export interface CoffeeRow {
	name: string;
	/** The share of calendar days somebody in the group plays, as measured. */
	active: number;
	shifts: number;
	/** Extra shifts at each level, on a day played and on any calendar day. */
	played: [number, number];
	calendar: [number, number];
	/** Calendar days until each level has paid for itself, the second counted on what it adds to the first. */
	payback: [number, number];
}

/** The same visits on the same days, with and without the facility; every group is first fitted to its measured shifts. */
export function coffeeRows(days = 6000): CoffeeRow[] {
	const [first, second] = FACILITY_PRICES.coffee_shop!;
	return HABIT_CASES.map(({ name, group, habit }) => {
		const { active, shifts } = POPULATION[group];
		const fitted = { ...habit, visits: calibrate(habit, shifts, WAIT) };
		const [without, one, two] = [0, 1, 2].map((level) =>
			countShifts(fitted, WAIT, coffeeFor(RULES.launch, level), { active, days }),
		) as [ShiftCount, ShiftCount, ShiftCount];
		const calendar: [number, number] = [
			one.aCalendarDay - without.aCalendarDay,
			two.aCalendarDay - without.aCalendarDay,
		];
		return {
			name,
			active,
			shifts: without.aDayPlayed,
			played: [one.aDayPlayed - without.aDayPlayed, two.aDayPlayed - without.aDayPlayed],
			calendar,
			payback: [first / (calendar[0] * TOP_SHIFT), second / ((calendar[1] - calendar[0]) * TOP_SHIFT)],
		};
	});
}

function coffeeTable(): string {
	return table(
		[
			"Who",
			"Plays on",
			"Shifts, day played",
			"Extra shifts, day played (1, 2)",
			"Mesos, **day played** (1, 2)",
			"Mesos, **calendar day** (1, 2)",
			"Pays back in **calendar days** (1, then 2)",
		],
		coffeeRows().map((row) => [
			row.name,
			percent(row.active),
			row.shifts.toFixed(2),
			row.played.map((extra) => `+${extra.toFixed(3)}`).join(", "),
			row.played.map((extra) => whole(extra * TOP_SHIFT)).join(", "),
			row.calendar.map((extra) => whole(extra * TOP_SHIFT)).join(", "),
			row.payback.map(whole).join(", "),
		]),
	);
}

function featureLines(runs: Result[]): string {
	const filled = runs.map((run) => run.contracts.filled / Math.max(1, run.contracts.opened));
	const paid = runs.map((run) => run.contracts.paid / Math.max(1, run.contracts.filled));
	const helped = runs.map((run) => run.contracts.helpers / Math.max(1, run.contracts.opened));
	const withKits = runs.filter((run) => run.kits.mechanicDays > 0);
	const daily = withKits.map((run) => run.kits.saved / run.kits.mechanicDays);
	return [
		`- Contracts filled: ${range(filled, percent)}. People who add something: ${range(helped, whole)}. Paid each time: ${range(paid, whole)}.`,
		`- A Mechanic's kits save ${range(daily, whole)} mesos of tools for each day they play, and ${whole(Math.max(...runs.map((run) => run.kits.bestDay)))} on the best day seen.`,
		`- Most repairs on one tool: ${percent(Math.max(...runs.map((run) => run.mostRepaired)))} of its uses when new.`,
		`- Mesos spent on facilities: ${range(
			runs.map((run) => -(run.ledger.facilities ?? 0)),
			millions,
		)}.`,
	].join("\n");
}

function ruleLines(runs: Record<string, Result[]>): string {
	const share = (all: Result[], part: (run: Result) => number, of: (run: Result) => number): string =>
		range(
			all.map((run) => part(run) / Math.max(1, of(run))),
			percent,
		);
	const launch = runs.launch!;
	const followers = launch.map((run) => Math.max(...Object.values(run.steps)));
	return [
		`- Attempts refused because the target was robbed less than an hour before: ${share(
			launch,
			(run) => run.robberies.protectedTarget,
			(run) => run.robberies.tried,
		)}.`,
		`- Days with a daily quest finished on which all three were: ${share(
			launch,
			(run) => run.questDays.all,
			(run) => run.questDays.any,
		)}.`,
		`- People who finished at least one First step: ${range(followers, whole)}. All of these, by step: ${(
			Object.keys(launch[0]!.steps) as Step[]
		)
			.map((name) => `${STEP_NAMES[name]} ${whole(middle(launch.map((run) => run.steps[name])))}`)
			.join(", ")}.`,
	].join("\n");
}

const STEP_NAMES: Record<Step, string> = {
	daily: "claim the daily",
	shift: "work a shift",
	job: "take a job",
	fiveCasts: "fish five times",
	sale: "sell a catch",
	quest: "finish a daily quest",
	bank: "bank 1,000",
	profession: "ten shifts",
};

function sources(runs: Result[], group: PlayingGroup): string {
	const names = [...new Set(runs.flatMap((run) => Object.keys(run.perDay[group])))];
	return table(
		["Source", `A day played, ${group}`],
		names
			.map((name) => ({ name, value: middle(runs.map((run) => run.perDay[group][name] ?? 0)) }))
			.sort((a, b) => b.value - a.value)
			.map(({ name, value }) => [name, whole(value)]),
	);
}

export function report({ seeds = SEEDS, days = 180 } = {}): string {
	const main = ["today", "approved", "launch"] as const;
	const single = ["optionA", "noSteps", "noCareers", "noFacilities", "noContracts"] as const;
	const all = [...main, ...single];
	const runs = runAll(all, seeds, days);
	const at = [90, 180].filter((day) => day <= days);
	return [
		"# Economy simulation: results",
		`54 people, ${seeds} seeds, ${days} days. Brackets hold the middle 80% of the servers. Made by \`npm run sim:economy\`; how it works and what it assumes is in [economy-simulation.md](economy-simulation.md).`,
		"## Money and who holds it",
		wealthTable(runs, all, at),
		"## The middle person in each group",
		middleTable(runs, main, at),
		"## Prestige",
		prestigeTable(runs, ["today", "approved", "launch", "optionA"]),
		"## Contracts, kits and facilities at launch",
		featureLines(runs.launch!),
		"## Robbery, daily quests and First steps",
		ruleLines(runs),
		"## Coffee break: one shift in any 24 hours, up to 30, then 60 minutes early",
		`An extra shift is counted at ${whole(TOP_SHIFT)} mesos, a level 10 Doctor's, so these are the shortest paybacks: a lower job takes longer. The shifts a day and the share of days played are measured. When people come by is assumed, which is why several habits are shown.`,
		coffeeTable(),
		"## Where the money comes from at launch",
		sources(runs.launch!, "heavy"),
		sources(runs.launch!, "regular"),
	].join("\n\n");
}
