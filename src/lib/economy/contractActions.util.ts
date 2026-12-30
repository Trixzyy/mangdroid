import { type Channel } from "discord.js";
import { CONTRACT, DAY_MS } from "@config/constants";
import { ACTIVITY_OF_DEED } from "@config/moneySources";
import { type TestifyClient } from "@core/client";
import { icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { type EconomyAccount } from "@database/models/economy.schema";
import { sumActivities } from "@database/repositories/economyDayRepository";
import {
	claimContractShare,
	countActivity,
	countOwnContract,
	findAccount,
	hasActiveAccounts,
} from "@database/repositories/economyRepository";
import {
	addToContract,
	type ContractCount,
	getContract,
	markContractFilled,
	openContract,
} from "@database/repositories/townContractRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { sayInPublic } from "@lib/discord/channels.util";
import {
	contractHistory,
	contractOwed,
	contractReward,
	contractShareOf,
	contractTurn,
	type ContractView,
	findContract,
	isContractPart,
	isExpert,
	limitOf,
	PART_WORDS,
	partSize,
	peoplePaidFor,
} from "@lib/economy/contracts.util";
import { type Deed } from "@lib/economy/quests.util";
import { formatMesos, formatNumber } from "@lib/format/format.util";
import { atRate } from "@testify/shared";

/** The contract that is on, opened by whoever needs it first; null while too few people play for one. */
async function currentContract(guildId: string, now: number): Promise<ContractCount | null> {
	const { turn, kind } = contractTurn(now);
	const open = await getContract(guildId, turn);
	if (open !== null) return open;
	const since = new Date(now - CONTRACT.historyDays * DAY_MS);
	if (!(await hasActiveAccounts(guildId, since, CONTRACT.leastPeople))) return null;

	const done = await sumActivities(guildId, contractHistory(turn));
	const targets = Object.fromEntries(
		kind.parts.map((part) => [part, partSize(part, done[ACTIVITY_OF_DEED[part]] ?? 0)]),
	);
	return openContract(guildId, { turn, kind: kind.id, targets });
}

export interface ContractNews {
	/** Where the part stands, for the reply to what was just done. */
	line: string;
	/** The contract's name and what a share is worth, when this was the action that filled it. */
	filled?: { name: string; mesos: number };
}

/** Counts one finished action towards the contract, unless it asks for something else or this member is at their limit. */
export async function contributeTo(
	account: Pick<EconomyAccount, "guildId" | "userId" | "careers">,
	deed: Deed,
	now: number,
): Promise<ContractNews | null> {
	if (!isContractPart(deed)) return null;
	const { guildId, userId } = account;
	const contract = await currentContract(guildId, now);
	const size = contract?.targets[deed];
	const kind = findContract(contract?.kind ?? "");
	if (contract === null || size === undefined || kind === undefined) return null;

	const weight = isExpert(account.careers, kind) ? 2 : 1;
	const { amount, actions } = await countOwnContract(
		guildId,
		userId,
		{ turn: contract.turn, part: deed },
		weight,
		limitOf(size),
	);
	if (amount === 0) return null;
	const after = await addToContract(guildId, contract.turn, deed, amount, actions === CONTRACT.minActions);
	if (after === null) return null;

	const isFilled = await fillIfDone(guildId, userId, after, now);
	const total = Math.min(size, after.totals[deed] ?? 0);
	return {
		line: `-# ${kind.name}: ${formatNumber(total)} of ${formatNumber(size)} ${PART_WORDS[deed]}. \`/quests goal\``,
		...(isFilled
			? {
					filled: {
						name: kind.name,
						mesos: atRate(contractReward(after.helpers), (await getTuning(guildId)).questRate),
					},
				}
			: {}),
	};
}

async function fillIfDone(guildId: string, userId: string, contract: ContractCount, now: number): Promise<boolean> {
	const done = Object.entries(contract.targets).every(([part, size]) => (contract.totals[part] ?? 0) >= size);
	if (!done || contract.filled || !(await markContractFilled(guildId, contract))) return false;
	await countActivity(guildId, userId, ACTIVITY_OF_DEED.contract, new Date(now).toISOString().slice(0, 10));
	return true;
}

/** Tells the channel that a contract is done, once, and nobody by name. */
export async function announceContract(
	client: Pick<TestifyClient, "logger">,
	channel: Channel | null,
	news: ContractNews | undefined,
): Promise<void> {
	if (news?.filled === undefined) return;
	await sayInPublic(
		client,
		channel,
		`${icon("flag")} **${news.filled.name}** is done! Everybody who helped at least ${String(CONTRACT.minActions)} times can claim ${formatMesos(news.filled.mesos, { bold: true })} with \`/quests goal\`, and more if others still join in.`,
	);
}

export interface ContractStatus {
	/** The one that is on, or null while too few people play for one. */
	current: ContractView | null;
	/** The one before, only when this member helped with it. */
	last: ContractView | null;
}

export async function readContracts(
	guildId: string,
	account: Pick<EconomyAccount, "contract" | "lastContract">,
	now: number,
): Promise<ContractStatus> {
	const { before } = contractTurn(now);
	const [current, last] = await Promise.all([currentContract(guildId, now), getContract(guildId, before)]);
	const seen = (contract: ContractCount | null): ContractView | null =>
		contract === null ? null : { ...contract, mine: contractShareOf(account, contract.turn) };
	return { current: seen(current), last: contractShareOf(account, before) === null ? null : seen(last) };
}

/** Pays what one member is still owed for a filled contract: the one that is on, or the one before it. */
export async function claimContract(
	guildId: string,
	userId: string,
	turn: string,
	now = Date.now(),
): Promise<{ mesos: number; bait: number }> {
	const current = contractTurn(now);
	if (turn !== current.turn && turn !== current.before) {
		throw new UserFacingError("That contract is too old to claim. A reward waits until the next contract is over.");
	}
	const contract = await getContract(guildId, turn);
	if (contract?.filled !== true) throw new UserFacingError("That contract is not finished.");
	const account = await findAccount(guildId, userId);
	const mine = account === null ? null : contractShareOf(account, turn);
	const from = mine?.paidFor ?? 0;
	const mesos = atRate(contractOwed({ ...contract, mine }), (await getTuning(guildId)).questRate);
	const share = { mesos, bait: from === 0 ? CONTRACT.bait : 0 };
	const people = { from, to: peoplePaidFor(contract.helpers) };
	if (people.to <= from || !(await claimContractShare(guildId, userId, turn, people, share))) {
		throw new UserFacingError(
			`You have claimed this already, or helped fewer than ${String(CONTRACT.minActions)} times.`,
		);
	}
	return share;
}
