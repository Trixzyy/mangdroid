import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { format, resolveConfig } from "prettier";
import { type Sizes } from "./economySimulation/people";
import { type Attitude, type FinishedProject, type ProjectRules } from "./economySimulation/project";
import { type Rules, RULES } from "./economySimulation/rules";
import { type Result, simulate } from "./economySimulation/simulate";

/** Plays the proposed Server Project on made-up servers and prints how long it takes and what it costs. */

interface Server {
	name: string;
	sizes: Sizes;
	seeds: number;
}

const SERVERS: readonly Server[] = [
	{ name: "Tiny, 4 who play", sizes: { heavy: 0, regular: 1, occasional: 3, inactive: 2 }, seeds: 60 },
	{ name: "Small, 6 who play", sizes: { heavy: 1, regular: 1, occasional: 4, inactive: 3 }, seeds: 60 },
	{ name: "Medium, 39 who play", sizes: { heavy: 8, regular: 8, occasional: 23, inactive: 15 }, seeds: 40 },
	{ name: "Large, 195 who play", sizes: { heavy: 40, regular: 40, occasional: 115, inactive: 75 }, seeds: 10 },
];

/** ASSUMED, all of it: nobody has ever been asked to give mesos away. */
const ATTITUDES: readonly Attitude[] = [
	{ name: "Few care", givers: 0.2, ofEarnings: 0.03, ofSavings: 0 },
	{ name: "Some care", givers: 0.4, ofEarnings: 0.08, ofSavings: 0.002 },
	{ name: "Many care", givers: 0.7, ofEarnings: 0.15, ofSavings: 0.01 },
	{ name: "Fades fast", givers: 0.5, ofEarnings: 0.15, ofSavings: 0.05, halvesAfter: 10 },
	{ name: "Big one-off gifts", givers: 0.25, ofEarnings: 0, ofSavings: 0.25 },
];

const START = 60;
const DAYS = 120;
const cap = (active: number): number => (active < 10 ? 0.5 : 0.25);
const SHARED = { startDay: START, first: 0, growth: 1, least: 500, cap } as const;

type Pricing = Omit<ProjectRules, "attitude">;

const PRICINGS: Record<string, Pricing> = {
	"Fixed prices": { ...SHARED, sizing: "fixed", stages: [5_000, 15_000, 40_000, 100_000, 200_000], eases: 1 },
	"By savings": { ...SHARED, sizing: "savings", stages: [0.025, 0.0375, 0.05, 0.0625, 0.075], eases: 1 },
	"By pace": { ...SHARED, sizing: "learned", stages: [3, 4, 5, 6, 7], first: 10_000, growth: 3, eases: 0.5 },
};
const PROPOSED = PRICINGS["By pace"]!;

const whole = (value: number): string => Math.round(value).toLocaleString("en-GB");
const percent = (value: number): string => `${(value * 100).toFixed(1)}%`;

function quantile(values: readonly number[], at: number): number {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.floor(at * sorted.length))] ?? 0;
}

const table = (head: readonly string[], rows: readonly (readonly string[])[]): string =>
	[head, head.map(() => "---"), ...rows].map((cells) => `| ${cells.join(" | ")} |`).join("\n");

interface Played {
	runs: Result[];
	firsts: (FinishedProject | undefined)[];
	/** Days from the first stage opening to the last one being paid for; never is a very large number. */
	took: number[];
}

function play(server: Server, project: ProjectRules, rules: Rules): Played {
	const runs = Array.from({ length: server.seeds }, (_, index) =>
		simulate(rules, { seed: index + 1, days: project.startDay + DAYS - 1, sizes: server.sizes, project }),
	);
	const firsts = runs.map((run) => run.project?.finished[0]);
	return {
		runs,
		firsts,
		took: firsts.map((done) => (done === undefined ? Infinity : done.finishedOn - done.startedOn + 1)),
	};
}

const inDays = (days: number): string => (Number.isFinite(days) ? whole(days) : `over ${String(DAYS)}`);
const finished = ({ firsts }: Played): string =>
	`${String(Math.round((100 * firsts.filter(Boolean).length) / firsts.length))}%`;

function comparison(): string {
	const rows = SERVERS.flatMap((server) =>
		ATTITUDES.map((attitude) => [
			server.name,
			attitude.name,
			...Object.values(PRICINGS).map((pricing) => {
				const played = play(server, { ...pricing, attitude }, RULES.today);
				return `${inDays(quantile(played.took, 0.5))} (${finished(played)})`;
			}),
		]),
	);
	return table(["Server", "Members", ...Object.keys(PRICINGS)], rows);
}

function proposed(rules: Rules, startDay: number, servers: readonly Server[]): string {
	const rows = servers.flatMap((server) => {
		const days = startDay + DAYS - 1;
		const without = Array.from({ length: server.seeds }, (_, index) =>
			simulate(rules, { seed: index + 1, days, sizes: server.sizes }).supplyByDay.at(-1)!,
		);
		return ATTITUDES.map((attitude) => {
			const played = play(server, { ...PROPOSED, startDay, attitude }, rules);
			const done = played.firsts.filter((first) => first !== undefined);
			const middle = (pick: (first: FinishedProject) => number): number => quantile(done.map(pick), 0.5);
			const given = played.runs.map(
				(run) => run.project!.given / (run.createdByDay.at(-1)! - (run.createdByDay[startDay - 2] ?? 0)),
			);
			const change = played.runs.map((run, index) => run.supplyByDay.at(-1)! / without[index]! - 1);
			return [
				server.name,
				attitude.name,
				[0.1, 0.5, 0.9].map((at) => inDays(quantile(played.took, at))).join(" / "),
				finished(played),
				whole(middle((first) => first.cost)),
				whole(middle((first) => first.contributors)),
				`${whole(100 * middle((first) => first.largest))}%`,
				percent(quantile(given, 0.5)),
				percent(quantile(change, 0.5)),
			];
		});
	});
	return table(
		[
			"Server",
			"Members",
			"Days, fast / middle / slow",
			`Done in ${String(DAYS)} days`,
			"Mesos, first project",
			"Givers",
			"Most from one",
			"Given, of new money",
			`Total wealth after ${String(DAYS)} days`,
		],
		rows,
	);
}

function report(): string {
	const medium = SERVERS.filter(({ name }) => name.startsWith("Medium"));
	return `# The Server Project: simulation results

Made by \`npm run sim:project\`. How the made-up members play is in [economy-simulation.md](economy-simulation.md); how
they give is **assumed** and written in \`ATTITUDES\`. Only the medium server's play was ever measured, over ten days in
December 2026. The other sizes are the same kinds of people in other numbers. A project opens on day ${String(START)}.

## Three ways to price a stage

Days until the first project is finished in the middle server, and how many servers finish one in ${String(DAYS)} days.

${comparison()}

## The proposed prices, with today's rules

Fast and slow are the quickest and slowest tenth. "Total wealth" sets each server against itself without a project.

${proposed(RULES.today, START, SERVERS)}

## Medium server, once the approved rules and launch features are in

${proposed(RULES.launch, START, medium)}

## Medium server, opened the day after a reset

${proposed(RULES.today, 1, medium)}
`;
}

async function main(): Promise<void> {
	const { values } = parseArgs({ options: { write: { type: "string" } } });
	const text = report();
	console.log(text);
	if (values.write === undefined) return;
	const options = { ...(await resolveConfig(values.write)), parser: "markdown" };
	writeFileSync(values.write, await format(text, options), "utf8");
}

main().catch((error: unknown) => {
	console.error(error);
	process.exit(1);
});
