import { type Activity, CONTRACT, CONTRACTS, LEAST, type Profession } from "./rules";

/** Town contracts as they are planned to work: what counts, for how much, and who is paid. */

export interface Contract {
	parts: readonly Activity[];
	professions: readonly Profession[];
	target: Record<string, number>;
	total: Record<string, number>;
	/** What one account has put into each part, and how many of its actions counted. */
	own: Map<number, { share: Record<string, number>; actions: number }>;
}

/** Rounded up to a multiple of four, so four people at their limit fill a part exactly and three never can. */
export function targetFor(activity: Activity, inThreeDays: number): number {
	return Math.max(LEAST[activity], Math.ceil((inThreeDays * CONTRACT.share) / 4) * 4);
}

export function openContract(turn: number, inThreeDays: Record<Activity, number>): Contract {
	const { parts, professions } = CONTRACTS[turn % CONTRACTS.length]!;
	return {
		parts,
		professions,
		target: Object.fromEntries(parts.map((part) => [part, targetFor(part, inThreeDays[part])])),
		total: Object.fromEntries(parts.map((part) => [part, 0])),
		own: new Map(),
	};
}

/**
 * One finished action. It counts only while the account is under a quarter of the part, and an expert's double weight is
 * cut at that same quarter. Returns whether it counted; however much it weighed, it is one of the three.
 */
export function contribute(contract: Contract, person: number, activity: Activity, expert: boolean): boolean {
	const target = contract.target[activity];
	if (target === undefined) return false;
	const own = contract.own.get(person) ?? { share: {}, actions: 0 };
	const room = target * CONTRACT.cap - (own.share[activity] ?? 0);
	if (room <= 0) return false;
	const weight = Math.min(expert ? 2 : 1, room);
	own.share[activity] = (own.share[activity] ?? 0) + weight;
	own.actions += 1;
	contract.own.set(person, own);
	contract.total[activity] = contract.total[activity]! + weight;
	return true;
}

export function isFilled(contract: Contract): boolean {
	return contract.parts.every((part) => contract.total[part]! >= contract.target[part]!);
}

export function paidFor(contract: Contract): number[] {
	if (!isFilled(contract)) return [];
	return [...contract.own].filter(([, own]) => own.actions >= CONTRACT.minimum).map(([person]) => person);
}
