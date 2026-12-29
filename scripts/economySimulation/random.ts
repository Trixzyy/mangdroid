/** Random numbers that every set of rules meets in the same order, so two runs differ only by their rules. */

export type Roll = () => number;

function mulberry(seed: number): Roll {
	let state = seed | 0;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
	};
}

/**
 * One stream for each purpose, person and day. A rule that makes somebody roll once more for a shift must not change
 * what they catch tomorrow, or the difference between two runs is mostly luck.
 */
export function stream(seed: number, ...key: (string | number)[]): Roll {
	let hash = 2_166_136_261 ^ seed;
	for (const char of key.join(":")) hash = Math.imul(hash ^ char.charCodeAt(0), 16_777_619);
	const roll = mulberry(hash);
	roll();
	return roll;
}

export function between(roll: Roll, low: number, high: number): number {
	return low + roll() * (high - low);
}

/** A whole number whose average is `mean`, so 2.6 shifts is two or three rather than always two. */
export function countOf(roll: Roll, mean: number): number {
	return Math.floor(mean) + (roll() < mean % 1 ? 1 : 0);
}

export function poisson(roll: Roll, mean: number): number {
	const limit = Math.exp(-mean);
	let product = roll();
	let count = 0;
	while (product > limit) {
		product *= roll();
		count += 1;
	}
	return count;
}
