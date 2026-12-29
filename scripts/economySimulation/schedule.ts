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

/** The Coffee Shop's Coffee break: one shift in any 24 hours may start up to this many minutes early. */
export type Coffee = { minutes: number } | null;

export interface WorkState {
	/** Minutes since the run began, as the account's own `lastWorked` is. */
	lastWorked: number;
	/** When the last early shift was, which the 24 hours are counted from. */
	lastEarly: number;
}

export const newWork = (): WorkState => ({ lastWorked: -MINUTES_A_DAY, lastEarly: -MINUTES_A_DAY });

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
	const start = day * MINUTES_A_DAY;
	const end = start + habit.window;
	const visiting = roll("visits");
	const planned = Array.from(
		{ length: poisson(visiting, habit.visits * busy) },
		() => start + visiting() * habit.window,
	);
	const coming = roll("returns");
	const shifts: number[] = [];

	while (planned.length > 0) {
		planned.sort((a, b) => b - a);
		const now = planned.pop()!;
		const left = state.lastWorked + wait - now;
		if (left > 0) {
			if (coffee === null || left > coffee.minutes || now - state.lastEarly < MINUTES_A_DAY) continue;
			state.lastEarly = now;
		}
		state.lastWorked = now;
		shifts.push(now);
		// Both numbers are drawn whether or not they are used, so the next shift meets the same ones under every rule.
		const comes = coming() < habit.returns;
		const late = -Math.log(1 - coming()) * habit.lateness;
		// Somebody who comes back on purpose aims for the earliest minute they are allowed to work.
		const early = coffee === null ? 0 : Math.max(now + wait - coffee.minutes, state.lastEarly + MINUTES_A_DAY);
		const ready = coffee === null ? now + wait : Math.min(now + wait, early);
		if (comes && ready + late < end) planned.push(ready + late);
	}
	return shifts;
}

export interface ShiftCount {
	/** On a day they play. */
	aDayPlayed: number;
	/** On any day, the ones they stay away included. */
	aCalendarDay: number;
}

/** Counts shifts over many made-up days, on `active` of which the person plays at all. */
export function countShifts(habit: Habit, wait: number, coffee: Coffee, { active = 1, days = 4000 } = {}): ShiftCount {
	const state = newWork();
	let total = 0;
	let played = 0;
	for (let day = 0; day < days; day += 1) {
		if (stream(1, "plays", day)() >= active) continue;
		played += 1;
		total += shiftsOn(day, habit, state, wait, coffee, 1, (name) => stream(1, name, day)).length;
	}
	return { aDayPlayed: total / Math.max(1, played), aCalendarDay: total / days };
}

/** The number of unprompted visits that gives the measured number of shifts on a day played. */
export function calibrate(habit: Omit<Habit, "visits">, shifts: number, wait: number): number {
	let low = 0;
	let high = 40;
	for (let step = 0; step < 30; step += 1) {
		const visits = (low + high) / 2;
		if (countShifts({ ...habit, visits }, wait, null).aDayPlayed < shifts) low = visits;
		else high = visits;
	}
	return (low + high) / 2;
}
