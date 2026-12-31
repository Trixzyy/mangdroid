import { randomInt } from "node:crypto";

/** Who wins: no Discord and no database, so every rule here is a test. */

/** A whole number from 0 up to but not including `below`, each as likely as the next. */
export type Chooser = (below: number) => number;

/** The operating system's own randomness, which `randomInt` draws from without favouring the lower numbers. */
export const fairPick: Chooser = (below) => randomInt(below);

/**
 * Takes names out of the hat one at a time until enough of them can win. Each pick is from everybody left, so turning
 * one down gives their place to nobody in particular, and nobody can be drawn twice.
 */
export async function drawWinners(
	entrants: readonly string[],
	count: number,
	canWin: (userId: string) => Promise<boolean>,
	pick: Chooser = fairPick,
): Promise<string[]> {
	const hat = [...new Set(entrants)];
	const winners: string[] = [];

	while (winners.length < count && hat.length > 0) {
		const [drawn] = hat.splice(pick(hat.length), 1);
		if (drawn !== undefined && (await canWin(drawn))) winners.push(drawn);
	}
	return winners;
}
