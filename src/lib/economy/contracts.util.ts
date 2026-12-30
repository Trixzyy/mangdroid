import { CONTRACT, DAY_MS } from "@config/constants";
import { type ContractShare, type EconomyAccount } from "@database/models/economy.schema";
import { type ContractCount } from "@database/repositories/townContractRepository";

/** Town contracts as pure rules: which one is on, how big it is, what an action is worth in it and who is paid. */

export const CONTRACT_PARTS = ["work", "fish", "hunt", "scout", "quest"] as const;
export type ContractPart = (typeof CONTRACT_PARTS)[number];

interface ContractKind {
	id: string;
	name: string;
	/** What to do, said plainly. No made-up people and nobody's voice. */
	what: string;
	parts: readonly ContractPart[];
	/** The two jobs whose experience counts double. */
	jobs: readonly [string, string];
}

/** Taken in turn, so nobody can choose the easy one. */
export const CONTRACTS: readonly ContractKind[] = [
	{
		id: "harbour_festival",
		name: "The harbour festival",
		what: "Fish, work and scout together to get the festival ready.",
		parts: ["fish", "work", "scout"],
		jobs: ["ranger", "delivery_driver"],
	},
	{
		id: "old_lodge",
		name: "Mend the old lodge",
		what: "Hunt, work and finish daily quests together to repair the lodge.",
		parts: ["hunt", "work", "quest"],
		jobs: ["mechanic", "doctor"],
	},
	{
		id: "lost_river",
		name: "Map the lost river",
		what: "Scout, work and fish together to map the whole river.",
		parts: ["scout", "work", "fish"],
		jobs: ["ranger", "programmer"],
	},
	{
		id: "market_day",
		name: "Market day",
		what: "Work, finish daily quests and scout together to set up the market.",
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

/** How many people's worth a share is. Four parts are needed to fill anything, so it is never less than that. */
export function peoplePaidFor(helpers: number): number {
	return Math.min(CONTRACT.mostPeople, Math.max(CONTRACT.leastPeople, helpers));
}

/** What everybody who helped is paid once it is done, with this many of them, before the server's quest rate. */
export function contractReward(helpers: number): number {
	return peoplePaidFor(helpers) * CONTRACT.perPerson;
}

/** What this member can claim now: the whole share, or what it grew by since they last did. */
export function contractOwed({ filled, mine, helpers }: Pick<ContractView, "filled" | "mine" | "helpers">): number {
	if (!filled || mine === null || mine.actions < CONTRACT.minActions) return 0;
	return Math.max(0, peoplePaidFor(helpers) - mine.paidFor) * CONTRACT.perPerson;
}
