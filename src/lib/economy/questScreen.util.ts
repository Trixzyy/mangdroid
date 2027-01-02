import { ButtonStyle } from "discord.js";
import { CONTRACT, DAY_MS, GOAL, QUESTS } from "@config/constants";
import { type IconName } from "@config/icons";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { type EconomyAccount } from "@database/models/economy.schema";
import { factPart, iconFact } from "@lib/discord/card.util";
import { button, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, sectionWithButton, text } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { type ContractStatus } from "@lib/economy/contractActions.util";
import {
	contractOwed,
	type ContractPart,
	contractReward,
	type ContractView,
	findContract,
	isExpert,
	limitOf,
	PART_WORDS,
} from "@lib/economy/contracts.util";
import { findCosmetic, GOAL_TITLE } from "@lib/economy/cosmetics.util";
import { QUEST_TABS, QUESTS_PANEL_ID } from "@lib/economy/economy.constants";
import { facilitiesPaid, swapsLeft } from "@lib/economy/facilities.util";
import { FIRST_STEPS, nextStep, rewardText } from "@lib/economy/firstSteps.util";
import { claimable, type GoalWeek, weekEndsAt } from "@lib/economy/goal.util";
import { type GoalStatus } from "@lib/economy/goalActions.util";
import { smallLink } from "@lib/economy/guide.util";
import {
	ACHIEVEMENTS,
	businessesWorth,
	netWorthOf,
	nextQuestDay,
	prestigeBadge,
	prestigeCost,
	prestigeShare,
	questDay,
	questPay,
	questStates,
	statOf,
} from "@lib/economy/quests.util";
import { findJob } from "@lib/economy/shop.util";
import { wearTitleRow } from "@lib/economy/wonTitle.util";
import { discordTime, formatMesos, formatNumber, mesosText, progressBar } from "@lib/format/format.util";
import { atRate } from "@testify/shared";

export type QuestTab = (typeof QUEST_TABS)[number];

export function isQuestTab(value: string | undefined): value is QuestTab {
	return QUEST_TABS.some((tab) => tab === value);
}

type QuestAccount = Pick<
	EconomyAccount,
	| "quests"
	| "achievements"
	| "deeds"
	| "worked"
	| "heistSuccess"
	| "dailyStreak"
	| "prestige"
	| "businesses"
	| "bag"
	| "firstSteps"
	| "careers"
	| "wallet"
	| "bank"
	| "house"
	| "cosmetics"
>;

export interface QuestView {
	account: QuestAccount;
	tab: QuestTab;
	questRate: number;
	now: number;
	/** Shown above the tab, after a claim or a prestige. */
	note?: string;
	/** A title just won, offered to wear. */
	won?: string;
	/** The prestige tab asks again before anything is given up. */
	confirming?: boolean;
	/** The server's weekly goal, read for its tab alone. */
	goal?: GoalStatus;
	/** The town contract, read for the same tab. */
	contract?: ContractStatus;
}

const TAB_LABELS: Record<QuestTab, string> = {
	first: "First steps",
	today: "Today",
	goal: "Server goal",
	badges: "Achievements",
	prestige: "Prestige",
};
const TAB_ICON: Record<QuestTab, IconName> = {
	first: "mango",
	today: "clipboard",
	goal: "flag",
	badges: "trophy",
	prestige: "star",
};

/** The first steps leave the row once all are done, so it only ever holds what there is still something to do in. */
function tabRow(current: QuestTab, ownerId: string, stepsLeft: boolean): ContainerPart {
	return row(
		...QUEST_TABS.filter((tab) => tab !== "first" || stepsLeft || current === "first").map((tab) =>
			button({
				id: customId(QUESTS_PANEL_ID, "tab", tab, ownerId),
				label: TAB_LABELS[tab],
				icon: TAB_ICON[tab],
				style: tab === current ? ButtonStyle.Primary : ButtonStyle.Secondary,
				disabled: tab === current,
			}),
		),
	);
}

function firstStepParts({ account, questRate }: QuestView): ContainerPart[] {
	const paid = account.firstSteps ?? [];
	const done = FIRST_STEPS.filter((step) => paid.includes(step.id)).length;
	const next = nextStep(paid);
	const lines = FIRST_STEPS.map((step) => {
		if (paid.includes(step.id)) return `${icon("check")} ${step.text}`;
		const reward = `-# ${step.how} · ${rewardText(step.reward, questRate)}`;
		return step === next ? `${icon("mango")} **${step.text}**\n${reward}` : `${icon("todo")} ${step.text}\n${reward}`;
	});
	return [
		text(
			`## ${icon("mango")} First steps\n` +
				(next === undefined
					? "All done. You know your way around now."
					: `**${String(done)} of ${String(FIRST_STEPS.length)}** done. Each one pays by itself, once, and none of them runs out.`),
		),
		divider(),
		...lines.map((line) => text(line)),
		...(next === undefined ? [] : [text("-# Not sure how something works? `/ask` answers questions about the bot.")]),
	];
}

function todayParts(view: QuestView, ownerId: string): ContainerPart[] {
	const states = questStates(view.account, questDay(view.now));
	const parts: ContainerPart[] = [text(`## ${icon("clipboard")} Today's quests`)];
	const swaps = swapsLeft(view.account, questDay(view.now));
	const untouched = states.filter(({ progress, claimed }) => progress === 0 && !claimed);
	for (const { quest, progress, done, claimed } of states) {
		const reward = formatMesos(questPay(quest.reward, view.questRate, view.account.prestige));
		const mark = claimed ? icon("check") : done ? icon("mango") : icon("todo");
		parts.push(
			sectionWithButton(
				`${mark} **${quest.text}**\n${formatNumber(progress)} / ${formatNumber(quest.target)} · pays ${reward}`,
				button({
					id: customId(QUESTS_PANEL_ID, "claim", quest.id, ownerId),
					label: claimed ? "Claimed" : "Claim",
					style: ButtonStyle.Success,
					disabled: !done || claimed,
				}),
			),
		);
	}
	const bonus = formatMesos(questPay(QUESTS.allDoneBonus, view.questRate, view.account.prestige));
	const bonusLine =
		view.account.quests?.bonus === true
			? `${icon("check")} The bonus of ${bonus} is paid.`
			: `Claim all of them for a bonus of **${bonus}**.`;
	if (swaps > 0 && untouched.length > 0) {
		parts.push(
			text(
				`${icon("refresh")} **Quest desk** · ${String(swaps)} ${swaps === 1 ? "swap" : "swaps"} left today, for a quest you have not started`,
			),
			row(
				...untouched.map(({ quest }) =>
					button({ id: customId(QUESTS_PANEL_ID, "swap", quest.id, ownerId), label: `Swap: ${quest.text}` }),
				),
			),
		);
	}
	parts.push(text(`${bonusLine}\n-# New quests ${discordTime(nextQuestDay(view.now), "R")}${smallLink("quests")}`));
	return parts;
}

/** Trips of a week as a claim: its reward and the button for it. */
function claimPart(goal: GoalWeek, label: string, reward: string, ownerId: string): ContainerPart {
	return sectionWithButton(
		`${icon(goal.paid ? "check" : "gift")} **${label}**\n${reward}`,
		button({
			id: customId(QUESTS_PANEL_ID, "share", goal.week, ownerId),
			label: goal.paid ? "Claimed" : "Claim",
			style: ButtonStyle.Success,
			disabled: !claimable(goal),
		}),
	);
}

const GOAL_BAR = 14;

function goalParts({ goal, questRate, account }: QuestView, ownerId: string): ContainerPart[] {
	if (goal === undefined) return [];
	const { current, last } = goal;
	const reached = current.trips >= current.target;
	const title = account.cosmetics?.includes(GOAL_TITLE) === true ? undefined : findCosmetic(GOAL_TITLE)?.name;
	const reward = `${formatMesos(atRate(GOAL.reward, questRate))}${title === undefined ? "" : ` and the title **${title}**`}`;
	const head = [
		`## ${icon("flag")} This week's server goal`,
		`**${formatNumber(current.trips)} of ${formatNumber(current.target)} trips**${reached ? ", so it is reached!" : ""}`,
		progressBar(current.trips, current.target, GOAL_BAR),
		"",
		iconFact(
			"target",
			"Your trips",
			current.mine >= GOAL.minTrips
				? `${formatNumber(current.mine)}, enough for a share`
				: `${formatNumber(current.mine)} of the ${String(GOAL.minTrips)} you need`,
		),
		iconFact("clock", "Ends", discordTime(weekEndsAt(current.week), "R")),
	].join("\n");
	return [
		text(head),
		divider(),
		claimPart(current, "Your share", reward, ownerId),
		...(last !== null && claimable(last) ? [claimPart(last, "Last week's share", reward, ownerId)] : []),
		text(
			"-# Everybody's fishing, hunting and scouting counts, one for each trip. A share can be claimed until the end of the week after." +
				smallLink("goal"),
		),
	];
}

const CONTRACT_BAR = 10;

function contractClaimPart(contract: ContractView, label: string, questRate: number, ownerId: string): ContainerPart {
	const owed = contractOwed(contract);
	const isPaid = (contract.mine?.paidFor ?? 0) > 0;
	const worth = formatMesos(atRate(contractReward(contract.helpers), questRate));
	const more = formatMesos(atRate(owed, questRate));
	return sectionWithButton(
		`${icon(isPaid && owed === 0 ? "check" : "gift")} **${label}**\n` +
			(isPaid && owed > 0
				? `${more} more, for the people who joined in since`
				: `${worth} and ${String(CONTRACT.bait)} bait`),
		button({
			id: customId(QUESTS_PANEL_ID, "help", contract.turn, ownerId),
			label: isPaid && owed === 0 ? "Claimed" : "Claim",
			style: ButtonStyle.Success,
			disabled: owed === 0,
		}),
	);
}

/** How the reward grows with everybody who joins in. */
function helpersLine({ helpers }: ContractView, questRate: number): string {
	const each = formatMesos(atRate(CONTRACT.perPerson, questRate));
	const most = formatMesos(atRate(contractReward(CONTRACT.mostPeople), questRate));
	const people = `**${formatNumber(helpers)} ${helpers === 1 ? "person has" : "people have"} helped**`;
	return (
		`${icon("community")} ${people}\n` +
		(helpers >= CONTRACT.mostPeople
			? "-# The reward is as big as it gets."
			: `-# Each one adds ${each} to everybody's reward, up to ${most} each.`)
	);
}

/** What one part asks for, how far everybody is, and how much of it was theirs. */
function contractPartLine(contract: ContractView, part: ContractPart): string {
	const size = contract.targets[part] ?? 0;
	const total = Math.min(size, contract.totals[part] ?? 0);
	const mine = contract.mine?.parts[part] ?? 0;
	const limit = limitOf(size);
	return [
		`${icon(total >= size ? "check" : "todo")} **${formatNumber(total)} of ${formatNumber(size)}** ${PART_WORDS[part]}`,
		progressBar(total, size, CONTRACT_BAR),
		`-# Yours: ${formatNumber(mine)} of the ${formatNumber(limit)} one person can add`,
	].join("\n");
}

function contractParts({ contract, questRate, account }: QuestView, ownerId: string): ContainerPart[] {
	if (contract === undefined) return [];
	const { current, last } = contract;
	const before =
		last !== null && contractOwed(last) > 0
			? [
					contractClaimPart(
						last,
						`${findContract(last.kind)?.name ?? "The last contract"}: your reward`,
						questRate,
						ownerId,
					),
				]
			: [];
	const kind = findContract(current?.kind ?? "");
	if (current === null || kind === undefined) {
		return [
			divider(),
			text(
				`## ${icon("community")} Town contract\nNone is open. One opens when at least ${String(CONTRACT.leastPeople)} people have played here in the last two weeks.`,
			),
			...before,
		];
	}
	const jobs = kind.jobs.map((id) => findJob(id)?.name ?? id).join(" or ");
	const helped = current.mine?.actions ?? 0;
	return [
		divider(),
		text(
			`## ${icon("community")} ${kind.name}\n${kind.what}\n-# A town contract for everybody. It ends ${discordTime(Date.parse(current.turn) + CONTRACT.days * DAY_MS, "R")}`,
		),
		...kind.parts.map((part) => text(contractPartLine(current, part))),
		text(helpersLine(current, questRate)),
		contractClaimPart(
			current,
			current.filled ? "It is done!" : `You helped ${formatNumber(helped)} ${helped === 1 ? "time" : "times"}`,
			questRate,
			ownerId,
		),
		...before,
		text(
			`-# Helping ${String(CONTRACT.minActions)} times counts as having helped, and earns the reward once it is done. ` +
				(isExpert(account.careers, kind)
					? `You count double here, as a ${jobs}.`
					: `With ${String(CONTRACT.expertAt)} shifts as a ${jobs}, you count double.`) +
				" If it is not finished in time, nothing is lost.",
		),
	];
}

function badgeParts(view: QuestView): ContainerPart[] {
	const earned = new Set((view.account.achievements ?? []).map((entry) => entry.id));
	const lines = ACHIEVEMENTS.map((entry) => {
		const reward = entry.reward > 0 ? ` · ${formatMesos(atRate(entry.reward, view.questRate))}` : "";
		if (earned.has(entry.id)) return `${icon("check")} **${entry.name}**: ${entry.text}${reward}`;
		const progress = Math.min(statOf(view.account, entry.stat), entry.target);
		return `${icon("todo")} **${entry.name}**: ${entry.text} (${formatNumber(progress)} / ${formatNumber(entry.target)})${reward}`;
	});
	return [
		text(
			`## ${icon("trophy")} Achievements\n${String(earned.size)} of ${String(ACHIEVEMENTS.length)} earned. Each pays once, as soon as it is reached.`,
		),
		text(lines.join("\n")),
	];
}

/** What the bonus lands on, in the words members use. */
const BONUS_ON = "On shifts, the daily, gathering, houses, businesses and daily quests";

/** What a prestige would throw away that could still be turned into money first. */
function leftBehind({ account, now }: QuestView): string[] {
	const paid = facilitiesPaid(account.businesses);
	const catches = (account.bag ?? []).reduce((sum, stack) => sum + stack.quantity, 0);
	const unclaimed = questStates(account, questDay(now)).filter(({ done, claimed }) => done && !claimed).length;
	return [
		...(paid > 0 ? [`What you improved in your businesses, which cost ${formatMesos(paid, { bold: true })}`] : []),
		...(catches > 0
			? [
					`Your bag holds **${formatNumber(catches)} ${catches === 1 ? "catch" : "catches"}**. Sell ${catches === 1 ? "it" : "them"} first.`,
				]
			: []),
		...(unclaimed > 0
			? [
					`**${String(unclaimed)} finished ${unclaimed === 1 ? "quest" : "quests"}** not claimed. Claim ${unclaimed === 1 ? "it" : "them"} first.`,
				]
			: []),
	];
}

function prestigeParts(view: QuestView, ownerId: string): ContainerPart[] {
	const { account } = view;
	const level = account.prestige ?? 0;
	const percent = (at: number): string => `+${String(Math.round(prestigeShare(at) * 100))}%`;
	const heading = text(
		`## ${icon("star")} Prestige ${String(level)} of ${String(QUESTS.prestigeMax)} ${prestigeBadge(level)}`.trimEnd() +
			(level < QUESTS.prestigeMax ? "\nStart again on purpose, and earn more for good." : ""),
	);
	const bonus = factPart({
		icon: "star",
		title: "Your bonus",
		lines: [level === 0 ? "None yet" : `**${percent(level)}** pay`],
		small: BONUS_ON,
	});

	if (level >= QUESTS.prestigeMax) {
		return [heading, divider(), bonus, text("You have reached the top. There is nothing left to give up.")];
	}

	const cost = prestigeCost(level);
	const worth = netWorthOf(account);
	const holds = [
		["Wallet", account.wallet],
		["Bank", account.bank],
		["House", account.house?.value ?? 0],
		["Businesses", businessesWorth(account.businesses)],
	] as const;

	if (view.confirming === true) {
		const left = leftBehind(view);
		return [
			text(`## ${icon("warning")} Prestige to level ${String(level + 1)}?\nThis cannot be undone.`),
			divider(),
			factPart({
				icon: "moneybag",
				title: "You give up",
				lines: holds.filter(([, held]) => held > 0).map(([name, held]) => `${name}: ${formatMesos(held)}`),
				small:
					worth > cost ? `All of it goes, including the ${mesosText(worth - cost)} above the cost` : "All of it goes",
			}),
			...(left.length > 0 ? [factPart({ icon: "warning", title: "This is lost too", lines: left })] : []),
			factPart({ icon: "star", title: "You get", lines: [`**${percent(level + 1)}** pay, for good`], small: BONUS_ON }),
			divider(),
			row(
				button({
					id: customId(QUESTS_PANEL_ID, "yes", String(level), ownerId),
					label: `Prestige to ${String(level + 1)}`,
					icon: "star",
					style: ButtonStyle.Danger,
				}),
				button({ id: customId(QUESTS_PANEL_ID, "cancel", ownerId), label: "Cancel" }),
			),
		];
	}
	return [
		heading,
		divider(),
		bonus,
		factPart({
			icon: "target",
			title: `Next level: ${percent(level + 1)} pay`,
			lines: [
				`You are worth **${formatNumber(worth)}** of ${formatMesos(cost, { bold: true })}`,
				progressBar(Math.min(worth, cost), cost, GOAL_BAR),
			],
			small: holds.map(([name, held]) => `${name} ${formatNumber(held)}`).join(" · "),
		}),
		factPart({
			icon: "moneybag",
			title: "You give up",
			lines: ["Your wallet, bank, house and businesses", "Your bag and today's quest progress"],
		}),
		factPart({
			icon: "check",
			title: "You keep",
			lines: ["Your pet, items, tools, titles and colours", "Your job level, collections and achievements"],
		}),
		divider(),
		row(
			button({
				id: customId(QUESTS_PANEL_ID, "ask", ownerId),
				label: worth >= cost ? "Prestige" : `Need ${mesosText(cost - worth)} more`,
				icon: "star",
				style: ButtonStyle.Primary,
				disabled: worth < cost,
			}),
		),
		...(smallLink("prestige") === "" ? [] : [text(smallLink("prestige").trim())]),
	];
}

/** The quests panel: one tab at a time, with the tabs along the bottom. */
export function questScreen(view: QuestView, ownerId: string): ContainerMessage {
	const body =
		view.tab === "first"
			? firstStepParts(view)
			: view.tab === "today"
				? todayParts(view, ownerId)
				: view.tab === "goal"
					? [...goalParts(view, ownerId), ...contractParts(view, ownerId)]
					: view.tab === "badges"
						? badgeParts(view)
						: prestigeParts(view, ownerId);
	const parts: ContainerPart[] = [
		...(view.note !== undefined ? [text(view.note)] : []),
		...(view.won !== undefined ? [wearTitleRow(view.won, ownerId)] : []),
		...(view.note !== undefined || view.won !== undefined ? [divider()] : []),
		...body,
		divider(),
		tabRow(view.tab, ownerId, nextStep(view.account.firstSteps) !== undefined),
	];
	return containerMessage(container({ category: "economy", parts }));
}
