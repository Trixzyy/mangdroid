import type { PlayingGroup } from "./people";
import { poisson, type Roll, stream } from "./random";

/** When people come by and try to work, in minutes, so a shorter wait is worth only the shifts it really adds. */

export const MINUTES_A_DAY = 1440;

export interface Habit {
	/** ASSUMED: from the first to the last time they look at Discord in a day, in minutes. */
	window: number;
	/** CALIBRATED: unprompted visits in that window, set so the shifts match what was measured. */
	visits: number;
	/** ASSUMED: how often they come back for the next shift on purpose. */
	returns: number;
	/** ASSUMED: how late they are, on average, when they do. */
	lateness: number;
}

export const HABITS: Record<PlayingGroup, Habit> = {
	heavy: { window: 14 * 60, visits: 3.64, returns: 0.5, lateness: 45 },
	regular: { window: 11 * 60, visits: 1.511, returns: 0.25, lateness: 60 },
	occasional: { window: 6 * 60, visits: 0.38, returns: 0, lateness: 60 },
};

/** How the Coffee Shop helps. `shorter` is the approved rule; `early` lets one shift a day start before its time. */
export type Coffee = { kind: "shorter"; share: number } | { kind: "early"; minutes: number } | null;

export interface WorkState {
	/** Minutes since the run began, as the account's own `lastWorked` is. */
	lastWorked: number;
}

/** The minutes at which shifts were worked on one day, from the visits and the real wait between shifts. */
export function shiftsOn(
	day: number,
	habit: Habit,
	state: WorkState,
	wait: number,
	coffee: Coffee,
	busy: number,
	roll: (name: string) => Roll,
): number[] {
	const cooldown = coffee?.kind === "shorter" ? wait * (1 - coffee.share) : wait;
	const start = day * MINUTES_A_DAY;
	const end = start + habit.window;
	const visiting = roll("visits");
	const planned = Array.from(
		{ length: poisson(visiting, habit.visits * busy) },
		() => start + visiting() * habit.window,
	);
	const coming = roll("returns");
	const shifts: number[] = [];
	let earlyLeft = coffee?.kind === "early" ? 1 : 0;

	while (planned.length > 0) {
		planned.sort((a, b) => b - a);
		const now = planned.pop()!;
		const left = state.lastWorked + cooldown - now;
		if (left > 0) {
			if (coffee?.kind !== "early" || earlyLeft === 0 || left > coffee.minutes) continue;
			earlyLeft = 0;
		}
		state.lastWorked = now;
		shifts.push(now);
		// Both numbers are drawn whether or not they are used, so the next shift meets the same ones under every rule.
		const comes = coming() < habit.returns;
		const late = -Math.log(1 - coming()) * habit.lateness;
		// Somebody who comes back on purpose aims for the earliest minute they are allowed to work.
		const ready = now + cooldown - (coffee?.kind === "early" && earlyLeft > 0 ? coffee.minutes : 0);
		if (comes && ready + late < end) planned.push(ready + late);
	}
	return shifts;
}

/** Average shifts on a day played, over many made-up days. */
export function averageShifts(habit: Habit, wait: number, coffee: Coffee, days = 4000, seed = 1, busy = 1): number {
	const state: WorkState = { lastWorked: -MINUTES_A_DAY };
	let total = 0;
	for (let day = 0; day < days; day += 1) {
		total += shiftsOn(day, habit, state, wait, coffee, busy, (name) => stream(seed, name, day)).length;
	}
	return total / days;
}

/** The number of unprompted visits that gives the measured number of shifts. */
export function calibrate(habit: Omit<Habit, "visits">, shifts: number, wait: number): number {
	let low = 0;
	let high = 40;
	for (let step = 0; step < 30; step += 1) {
		const visits = (low + high) / 2;
		if (averageShifts({ ...habit, visits }, wait, null) < shifts) low = visits;
		else high = visits;
	}
	return (low + high) / 2;
}
