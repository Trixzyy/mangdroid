import { ButtonStyle } from "discord.js";
import { type EconomyCooldownKey } from "@config/constants";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { type EconomyAccount } from "@database/models/economy.schema";
import { button, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, text } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { type ContractStatus } from "@lib/economy/contractActions.util";
import { contractClaimable, findContract } from "@lib/economy/contracts.util";
import { QUESTS_PANEL_ID, STATS_PANEL_ID } from "@lib/economy/economy.constants";
import { nextStep, rewardText } from "@lib/economy/firstSteps.util";
import { toolFor } from "@lib/economy/gathering.util";
import { type Achievement, ACHIEVEMENTS, questDay, questStates, statOf } from "@lib/economy/quests.util";
import { startHint } from "@lib/economy/starting.util";
import { type CooldownState, cooldownStates } from "@lib/economy/statsCard.util";
import { discordTime, formatMesos, formatNumber } from "@lib/format/format.util";
import { type ServerTuning } from "@testify/shared";

/** `/economy today`: what is ready with a button for each, today's quests, the town contract and what to aim for next. */

export interface TodayView {
	/** With today's quests in place, as `openQuests` gives it. */
	account: EconomyAccount;
	opened: boolean;
	contract: ContractStatus;
	tuning: Pick<ServerTuning, "paceRate" | "petStrength" | "robbing" | "questRate">;
	now: number;
	/** What opening it has just paid, such as a first step already done. */
	note?: string;
}

/** What a button here runs, as `/command subcommand`. Robbing and heists need more than a press, so they have none. */
export const TODAY_RUNS: Partial<Record<EconomyCooldownKey, { command: string; subcommand: string | null }>> = {
	daily: { command: "daily", subcommand: null },
	work: { command: "work", subcommand: null },
	fish: { command: "gather", subcommand: "fish" },
	hunt: { command: "gather", subcommand: "hunt" },
	scout: { command: "gather", subcommand: "scout" },
	beg: { command: "beg", subcommand: null },
};

const PER_ROW = 5;

export function isTodayRun(key: string | undefined): key is EconomyCooldownKey {
	return key !== undefined && Object.hasOwn(TODAY_RUNS, key);
}

function runButtons(ready: readonly CooldownState[], ownerId: string): ContainerPart[] {
	const buttons = ready.map(({ key, label }) =>
		button({
			id: customId(STATS_PANEL_ID, "run", key, ownerId),
			label: key === "daily" ? "Daily" : label,
			style: ButtonStyle.Success,
		}),
	);
	return Array.from({ length: Math.ceil(buttons.length / PER_ROW) }, (_, index) =>
		row(...buttons.slice(index * PER_ROW, (index + 1) * PER_ROW)),
	);
}

function readyParts({ account, tuning, now, opened }: TodayView, ownerId: string): ContainerPart[] {
	const states = cooldownStates(account, tuning, now);
	const open = states.filter(({ readyAt }) => readyAt === null);
	const ready = open.filter(({ key }) => isTodayRun(key));
	const typed = open.filter(({ key }) => !isTodayRun(key)).map(({ command }) => `\`${command}\``);
	const waiting = states.flatMap(({ label, readyAt }) =>
		readyAt === null ? [] : [`${label} ${discordTime(readyAt, "R")}`],
	);
	const count = ready.length;
	return [
		text(
			`## ${icon("mango")} Today\n` +
				(count === 0
					? "**Nothing is ready yet.**"
					: `**${String(count)} ${count === 1 ? "thing is" : "things are"} ready for you.**`) +
				(typed.length === 0 ? "" : ` You can also use ${typed.join(" or ")}.`) +
				(opened ? "" : `\n-# ${startHint(true)}`),
		),
		...runButtons(ready, ownerId),
		...(waiting.length === 0 ? [] : [text(`${icon("clock")} ${waiting.join(" · ")}`)]),
	];
}

function questsText({ account, now }: TodayView): string {
	const states = questStates(account, questDay(now));
	const lines = states.map(({ quest, progress, done, claimed }) => {
		const mark = icon(claimed ? "check" : done ? "gift" : "todo");
		const state = claimed ? "claimed" : done ? "**ready to claim**" : `${String(progress)} of ${String(quest.target)}`;
		return `${mark} ${quest.text} · ${state}`;
	});
	return `### ${icon("clipboard")} Your quests\n${lines.join("\n")}`;
}

function contractText({ contract: { current, last } }: TodayView): string | null {
	const waiting = [current, last].some((one) => one !== null && contractClaimable(one));
	const kind = findContract(current?.kind ?? "");
	if (current === null || kind === undefined) {
		return waiting
			? `### ${icon("community")} Town contract\n${icon("gift")} Your reward is **ready to claim**.`
			: null;
	}
	const size = kind.parts.reduce((sum, part) => sum + (current.targets[part] ?? 0), 0);
	const done = kind.parts.reduce(
		(sum, part) => sum + Math.min(current.targets[part] ?? 0, current.totals[part] ?? 0),
		0,
	);
	const share = size === 0 ? 0 : Math.floor((done / size) * 100);
	const state = waiting
		? `${icon("gift")} Your reward is **ready to claim**.`
		: current.filled
			? "It is done, thanks to everybody who helped."
			: `**${String(share)}%** done together.`;
	return `### ${icon("community")} ${kind.name}\n${state}`;
}

/** The achievement they are closest to, leaving out any they have not begun. */
export function closestAchievement(account: EconomyAccount): { goal: Achievement; at: number } | undefined {
	const earned = new Set((account.achievements ?? []).map(({ id }) => id));
	return ACHIEVEMENTS.filter(({ id }) => !earned.has(id))
		.map((goal) => ({ goal, at: statOf(account, goal.stat) }))
		.filter(({ goal, at }) => at > 0 && at < goal.target)
		.sort((a, b) => b.at / b.goal.target - a.at / a.goal.target)[0];
}

function nextText({ account, tuning }: TodayView): string | null {
	const step = nextStep(account.firstSteps);
	if (step !== undefined) {
		return `### ${icon("target")} Next step\n**${step.text}** with ${step.how}\n-# ${rewardText(step.reward, tuning.questRate)}`;
	}
	const close = closestAchievement(account);
	if (close === undefined) return null;
	return (
		`### ${icon("target")} Nearly there\n**${close.goal.name}** · ${close.goal.text}\n` +
		`-# ${formatNumber(close.at)} of ${formatNumber(close.goal.target)}`
	);
}

function toolsHint(account: EconomyAccount): string | null {
	const missing = [
		...(toolFor(account.inventory, "fish") === undefined ? ["Fishing needs a rod"] : []),
		...(toolFor(account.inventory, "hunt") === undefined ? ["hunting needs a rifle"] : []),
	];
	if (missing.length === 0) return null;
	const said = missing.join(" and ");
	return `-# ${said.charAt(0).toUpperCase()}${said.slice(1)}, from the \`/shop\`.`;
}

export function todayScreen(view: TodayView, ownerId: string): ContainerMessage {
	const { account } = view;
	const sections = [questsText(view), contractText(view), nextText(view)].filter((part) => part !== null);
	const hint = toolsHint(account);
	return containerMessage(
		container({
			category: "economy",
			parts: [
				...(view.note === undefined ? [] : [text(view.note), divider()]),
				...readyParts(view, ownerId),
				...sections.flatMap((part) => [divider(), text(part)]),
				text(
					[`-# Wallet ${formatMesos(account.wallet)} · Bank ${formatMesos(account.bank)}`, hint]
						.filter((line) => line !== null)
						.join("\n"),
				),
				divider(),
				row(
					button({ id: customId(QUESTS_PANEL_ID, "tab", "today", ownerId), label: "Quests", icon: "clipboard" }),
					...(view.contract.current === null && view.contract.last === null
						? []
						: [
								button({
									id: customId(QUESTS_PANEL_ID, "tab", "goal", ownerId),
									label: "Town contract",
									icon: "community",
								}),
							]),
					button({ id: customId(STATS_PANEL_ID, "stats", ownerId), label: "Your stats", icon: "chart" }),
					button({ id: customId(STATS_PANEL_ID, "today", ownerId), label: "Refresh", icon: "refresh" }),
				),
			],
		}),
	);
}
