import { type Group } from "./people";
import { stream } from "./random";

/** The Server Project as it is proposed: what a stage asks for, who gives, and when the next one opens. */

const WEEK = 7;

export interface Attitude {
	name: string;
	/** ASSUMED: the share of members who ever give anything. At least one always does, or there is nothing to time. */
	givers: number;
	/** ASSUMED: the share of a day's earnings a giver puts in, on a day they play. */
	ofEarnings: number;
	/** ASSUMED: the share of the money they have saved that a giver adds on top, on a day they play. */
	ofSavings: number;
	/** ASSUMED: after this many days they give half as much, and half of that after as many again. */
	halvesAfter?: number;
}

export interface ProjectRules {
	startDay: number;
	/**
	 * How stages are priced: `fixed` is mesos, whatever the server. `savings` is a share of what active members hold.
	 * `learned` is how many days of what the server really gave to the stage before.
	 */
	sizing: "fixed" | "savings" | "learned";
	/** One number a stage, in the unit `sizing` names. */
	stages: readonly number[];
	/** What the very first stage asks for when there is nothing to learn from. */
	first: number;
	/** A learned stage asks for at most this many times what the one before did. */
	growth: number;
	/** No stage asks for less. */
	least: number;
	/** The largest share of a stage one member can pay, on a server with this many active members. */
	cap: (active: number) => number;
	/** What an unfinished stage's price is multiplied by each Monday; 1 leaves it. */
	eases: number;
	attitude: Attitude;
}

export interface FinishedProject {
	startedOn: number;
	finishedOn: number;
	cost: number;
	contributors: number;
	/** The largest share one member paid. */
	largest: number;
}

export interface ProjectRun {
	finished: FinishedProject[];
	given: number;
	/** What each stage asked for, in order, over every project. */
	asked: number[];
	stage: number;
	target: number;
	paid: number;
	/** The day the stage opens. */
	opens: number;
	startedOn: number;
	cost: number;
	/** Mesos a day the last finished stage took in, from its opening to its end. */
	pace: number;
	/** What the last finished stage asked for when it opened. */
	last: number;
	inStage: Map<number, number>;
	inProject: Map<number, number>;
}

interface Giver {
	id: number;
	group: Group;
	money: number;
	lastActive: number;
	flows: Record<string, number>;
}

const earnedBefore = new WeakMap<object, number>();

/** What somebody was paid since this was last asked. What they were ever paid only grows, so the difference is new. */
function earnedSince(person: Giver): number {
	const ever = Object.values(person.flows).reduce((sum, amount) => sum + Math.max(0, amount), 0);
	const since = ever - (earnedBefore.get(person) ?? 0);
	earnedBefore.set(person, ever);
	return since;
}

const ACTIVE_DAYS = 14;

export function startProject({ startDay }: ProjectRules): ProjectRun {
	return {
		finished: [],
		given: 0,
		asked: [],
		stage: 0,
		target: 0,
		paid: 0,
		opens: startDay,
		startedOn: startDay,
		cost: 0,
		pace: 0,
		last: 0,
		inStage: new Map(),
		inProject: new Map(),
	};
}

/** Two figures and noughts, so a stage asks for 48,000 and not 48,317. */
export function roundTarget(value: number): number {
	const unit = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, value))) - 1);
	return Math.floor(value / unit) * unit;
}

export function giveToProject<P extends Giver>(
	rules: ProjectRules,
	run: ProjectRun,
	{ seed, day, people, online }: { seed: number; day: number; people: readonly P[]; online: readonly P[] },
	take: (person: P, amount: number) => void,
): void {
	const today = new Map(people.map((person) => [person.id, earnedSince(person)]));
	if (day < run.opens) return;
	const active = people.filter((person) => day - person.lastActive < ACTIVE_DAYS);
	const price = (): number => {
		const step = rules.stages[run.stage]!;
		if (rules.sizing === "fixed") return step;
		if (rules.sizing === "savings") return step * active.reduce((sum, { money }) => sum + money, 0);
		return run.last === 0 ? rules.first : Math.min(step * run.pace, run.last * rules.growth);
	};
	if (run.target === 0) {
		run.target = roundTarget(Math.max(rules.least, price()));
		run.asked.push(run.target);
	} else if ((day - run.opens) % WEEK === 0) {
		run.target = Math.max(run.paid, Math.ceil(run.target * rules.eases));
	}

	const { givers, ofEarnings, ofSavings, halvesAfter } = rules.attitude;
	const keen = halvesAfter === undefined ? 1 : 0.5 ** ((day - rules.startDay) / halvesAfter);
	const drawn = (person: P): number => stream(seed, "gives", person.id)();
	const keenest = people
		.filter(({ group }) => group !== "inactive")
		.reduce((best, person) => (drawn(person) < drawn(best) ? person : best));
	const most = Math.ceil(run.target * rules.cap(active.length));
	for (const person of online) {
		if (run.paid >= run.target) break;
		if (drawn(person) >= givers && person !== keenest) continue;
		const own = run.inStage.get(person.id) ?? 0;
		const wish = keen * ((today.get(person.id) ?? 0) * ofEarnings + person.money * ofSavings);
		const amount = Math.floor(Math.min(wish, most - own, run.target - run.paid, person.money));
		if (amount <= 0) continue;
		take(person, amount);
		run.paid += amount;
		run.given += amount;
		run.inStage.set(person.id, own + amount);
		run.inProject.set(person.id, (run.inProject.get(person.id) ?? 0) + amount);
	}
	if (run.paid < run.target) return;
	run.pace = run.paid / (day - run.opens + 1);
	run.last = run.asked.at(-1)!;
	run.cost += run.paid;
	run.stage += 1;
	run.target = 0;
	run.paid = 0;
	run.inStage.clear();
	// The next Monday, counting the day the feature opened as one, however soon this stage was paid for.
	run.opens += WEEK * Math.ceil((day + 1 - run.opens) / WEEK);
	if (run.stage < rules.stages.length) return;
	run.finished.push({
		startedOn: run.startedOn,
		finishedOn: day,
		cost: run.cost,
		contributors: run.inProject.size,
		largest: Math.max(...run.inProject.values()) / run.cost,
	});
	run.stage = 0;
	run.cost = 0;
	run.startedOn = run.opens;
	run.inProject.clear();
}
