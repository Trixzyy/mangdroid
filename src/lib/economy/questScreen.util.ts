import { ButtonStyle } from "discord.js";
import { GOAL, QUESTS } from "@config/constants";
import { type IconName } from "@config/icons";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { type EconomyAccount } from "@database/models/economy.schema";
import { iconFact } from "@lib/discord/card.util";
import { button, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, sectionWithButton, text } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { findCosmetic, GOAL_TITLE } from "@lib/economy/cosmetics.util";
import { QUEST_TABS, QUESTS_PANEL_ID } from "@lib/economy/economy.constants";
import { claimable, type GoalWeek, weekEndsAt } from "@lib/economy/goal.util";
import { type GoalStatus } from "@lib/economy/goalActions.util";
import { smallLink } from "@lib/economy/guide.util";
import {
	ACHIEVEMENTS,
	netWorthOf,
	nextQuestDay,
	prestigeBadge,
	prestigeCost,
	prestigeShare,
	questDay,
	questStates,
	statOf,
} from "@lib/economy/quests.util";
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
	| "wallet"
	| "bank"
	| "house"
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
}

const TAB_LABELS: Record<QuestTab, string> = {
	today: "Today",
	goal: "Server goal",
	badges: "Achievements",
	prestige: "Prestige",
};
const TAB_ICON: Record<QuestTab, IconName> = { today: "clipboard", goal: "flag", badges: "trophy", prestige: "star" };

function tabRow(current: QuestTab, ownerId: string): ContainerPart {
	return row(
		...QUEST_TABS.map((tab) =>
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

function todayParts(view: QuestView, ownerId: string): ContainerPart[] {
	const states = questStates(view.account, questDay(view.now));
	const parts: ContainerPart[] = [text(`## ${icon("clipboard")} Today's quests`)];
	for (const { quest, progress, done, claimed } of states) {
		const reward = formatMesos(atRate(quest.reward, view.questRate));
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
	const bonus = formatMesos(atRate(QUESTS.allDoneBonus, view.questRate));
	const bonusLine =
		view.account.quests?.bonus === true
			? `${icon("check")} The bonus of ${bonus} is paid.`
			: `Claim all of them for a bonus of **${bonus}**.`;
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

function goalParts({ goal, questRate }: QuestView, ownerId: string): ContainerPart[] {
	if (goal === undefined) return [];
	const { current, last } = goal;
	const reached = current.trips >= current.target;
	const reward = `${formatMesos(atRate(GOAL.reward, questRate))} and the title **${findCosmetic(GOAL_TITLE)?.name ?? ""}**`;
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
				smallLink("quests"),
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

function prestigeParts(view: QuestView, ownerId: string): ContainerPart[] {
	const level = view.account.prestige ?? 0;
	const worth = netWorthOf(view.account);
	const boost = Math.round(prestigeShare(level) * 100);
	const heading =
		`## ${icon("star")} Prestige ${String(level)} of ${String(QUESTS.prestigeMax)} ${prestigeBadge(level)}`.trimEnd();
	const now = `Your prestige adds **${String(boost)}%** to work, the daily and gathering.`;

	if (level >= QUESTS.prestigeMax)
		return [text(`${heading}\n${now}\nYou have reached the top. There is nothing left to give up.`)];

	const cost = prestigeCost(level);
	const next = Math.round(prestigeShare(level + 1) * 100);
	const body =
		`${heading}\n${now}\n\n` +
		`**Next:** ${String(next)}% for a net worth of ${formatMesos(cost, { bold: true })}. You have ${formatMesos(worth, { bold: true })}.\n` +
		"**You give up** your wallet, your bank and your house and businesses.\n" +
		"**You keep** your pet, your items and tools, your bag, your job level and your achievements." +
		smallLink("prestige");

	if (view.confirming === true) {
		return [
			text(body),
			text("### Are you sure?\nThis cannot be undone."),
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
		text(body),
		row(
			button({
				id: customId(QUESTS_PANEL_ID, "ask", ownerId),
				label: worth >= cost ? "Prestige" : `Need ${mesosText(cost - worth)} more`,
				icon: "star",
				style: ButtonStyle.Primary,
				disabled: worth < cost,
			}),
		),
	];
}

/** The quests panel: one tab at a time, with the tabs along the bottom. */
export function questScreen(view: QuestView, ownerId: string): ContainerMessage {
	const body =
		view.tab === "today"
			? todayParts(view, ownerId)
			: view.tab === "goal"
				? goalParts(view, ownerId)
				: view.tab === "badges"
					? badgeParts(view)
					: prestigeParts(view, ownerId);
	const parts: ContainerPart[] = [
		...(view.note !== undefined ? [text(view.note)] : []),
		...(view.won !== undefined ? [wearTitleRow(view.won, ownerId)] : []),
		...(view.note !== undefined || view.won !== undefined ? [divider()] : []),
		...body,
		divider(),
		tabRow(view.tab, ownerId),
	];
	return containerMessage(container({ category: "economy", parts }));
}
