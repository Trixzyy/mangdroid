import { CONTRACT, DAY_MS } from "@config/constants";
import { type ContractShare, type EconomyAccount } from "@database/models/economy.schema";
import { type ContractCount } from "@database/repositories/townContractRepository";

/** Town contracts as pure rules: which one is on, how big it is, what an action is worth in it and who is paid. */

export const CONTRACT_PARTS = ["work", "fish", "hunt", "scout", "quest"] as const;
export type ContractPart = (typeof CONTRACT_PARTS)[number];

interface ContractKind {
	id: string;
	name: string;
	story: string;
	parts: readonly ContractPart[];
	/** The two jobs whose experience counts double. */
	jobs: readonly [string, string];
}

/** Taken in turn, so nobody can choose the easy one. */
export const CONTRACTS: readonly ContractKind[] = [
	{
		id: "harbour_festival",
		name: "The harbour festival",
		story: "Somebody promised fried fish for everybody. Nobody has any fish.",
		parts: ["fish", "work", "scout"],
		jobs: ["ranger", "delivery_driver"],
	},
	{
		id: "old_lodge",
		name: "Mend the old lodge",
		story: "The roof is in the kitchen, and something with antlers has moved in.",
		parts: ["hunt", "work", "quest"],
		jobs: ["mechanic", "doctor"],
	},
	{
		id: "lost_river",
		name: "Map the lost river",
		story: "It was here last week. Several people have signed a statement.",
		parts: ["scout", "work", "fish"],
		jobs: ["ranger", "programmer"],
	},
	{
		id: "market_day",
		name: "Market day",
		story: "Forty stalls, one extension lead, and it opens in three days.",
		parts: ["work", "quest", "scout"],
		jobs: ["doctor", "delivery_driver"],
	},
];

export const PART_WORDS: Record<ContractPart, string> = {
	work: "shifts",
	fish: "casts",
	hunt: "hunts",
	scout: "scouting trips",
	quest: "daily quests claimed",
};

export function isContractPart(deed: string): deed is ContractPart {
	return (CONTRACT_PARTS as readonly string[]).includes(deed);
}

export function findContract(id: string): ContractKind | undefined {
	return CONTRACTS.find((contract) => contract.id === id);
}

const dayText = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** The stretch of days a moment falls in: the day it began, the one before it, when it ends and whose turn it is. */
export function contractTurn(now: number): { turn: string; before: string; endsAt: number; kind: ContractKind } {
	const count = Math.floor(now / DAY_MS / CONTRACT.days);
	const first = count * CONTRACT.days;
	return {
		turn: dayText(first),
		before: dayText(first - CONTRACT.days),
		endsAt: (first + CONTRACT.days) * DAY_MS,
		kind: CONTRACTS[count % CONTRACTS.length]!,
	};
}

/** The days a contract's size is worked out from: whole ones, up to the day before it opened. */
export function contractHistory(turn: string): string[] {
	const first = Date.parse(turn) / DAY_MS;
	return Array.from({ length: CONTRACT.historyDays }, (_, index) => dayText(first - 1 - index));
}

/** Rounded up to a multiple of four, so four people at their limit fill a part exactly and three never can. */
export function partSize(part: ContractPart, inHistory: number): number {
	const usual = (inHistory / CONTRACT.historyDays) * CONTRACT.days;
	return Math.max(CONTRACT.least[part], Math.ceil((usual * CONTRACT.share) / 4) * 4);
}

/** The most one account can put into a part. */
export function limitOf(size: number): number {
	return Math.floor(size * CONTRACT.limit);
}

/** Whether somebody knows one of a contract's two jobs well enough to count double. */
export function isExpert(careers: Record<string, number> | undefined, kind: Pick<ContractKind, "jobs">): boolean {
	return kind.jobs.some((job) => (careers?.[job] ?? 0) >= CONTRACT.expertAt);
}

/** What somebody put into one contract, wherever on the account it is kept. */
export function contractShareOf(
	account: Pick<EconomyAccount, "contract" | "lastContract">,
	turn: string,
): ContractShare | null {
	return [account.contract, account.lastContract].find((share) => share?.turn === turn) ?? null;
}

export interface ContractView extends ContractCount {
	/** This member's own part, which nobody else is shown. */
	mine: ContractShare | null;
}

export function contractClaimable({ filled, mine }: Pick<ContractView, "filled" | "mine">): boolean {
	return filled && mine !== null && mine.actions >= CONTRACT.minActions && !mine.paid;
}
