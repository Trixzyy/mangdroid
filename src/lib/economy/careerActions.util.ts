import { randomBytes } from "node:crypto";
import { type ActionRowBuilder, ButtonStyle, type MessageActionRowComponentBuilder } from "discord.js";
import { CAREERS } from "@config/constants";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { type JobTask } from "@database/models/economy.schema";
import { getOrCreateAccount, saveTask, settleTask } from "@database/repositories/economyRepository";
import { button, row } from "@lib/discord/components.util";
import { type MadeTask, makeTask, outcomeOf, PATROLS, ROADS, type TaskOutcome } from "@lib/economy/careers.util";
import { WORK_ID } from "@lib/economy/economy.constants";
import { bagCatches } from "@lib/economy/gatherActions.util";
import { BAIT_EMOJI } from "@lib/economy/gathering.util";
import { discordTime, formatMesos } from "@lib/format/format.util";

/** A shift's task: kept on the account with its answer, so a button only says which one was pressed. */

/** Gives somebody a task for the shift they were just paid for; the one before it, if any, is over. */
export async function offerTask(
	guildId: string,
	userId: string,
	shift: { jobId: string; experience: number; pay: number },
	roll: () => number,
	now: number,
): Promise<(MadeTask & { id: string; until: Date }) | null> {
	const made = makeTask(shift.jobId, shift.experience, roll);
	if (made === null) return null;
	const id = randomBytes(6).toString("hex");
	const until = new Date(now + CAREERS.taskMs);
	const right = made.options[made.answer] ?? "";
	await saveTask(guildId, userId, { id, kind: made.kind, answer: made.answer, right, pay: shift.pay, until });
	return { ...made, id, until };
}

/** What `answerTask`'s outcome replaces, so it is written the same way both times. */
const taskHeading = (): string => `### ${icon("briefcase")} On this shift`;

/** The last part of the shift's reply, right above its buttons. */
export function taskSection({ question, until }: { question: string; until: Date }): string {
	return `${taskHeading()}\n${question}\n\n-# Extra pay, until ${discordTime(until, "t")}. Nothing is lost if you leave it.`;
}

/** The shift's reply once its task is answered: what it paid stays, and the outcome takes the question's place. */
export function withOutcome(shift: string, outcome: string): string {
	const [paid = ""] = shift.split(/\n*^### /m);
	return `${paid}\n\n${taskHeading()}\n${outcome}`;
}

/** One button for each option. The button says which one it is, and nothing about which one is right. */
export function taskRow(
	task: { id: string; options: readonly string[] },
	ownerId: string,
): ActionRowBuilder<MessageActionRowComponentBuilder> {
	return row(
		...task.options.map((label, index) =>
			button({ id: customId(WORK_ID, "do", task.id, String(index), ownerId), label, style: ButtonStyle.Primary }),
		),
	);
}

/** Settles a task once, however often its buttons are pressed, and says how it went. */
export async function answerTask(
	guildId: string,
	userId: string,
	taskId: string,
	choice: number,
	roll: () => number,
	now = Date.now(),
): Promise<string> {
	const { task } = await getOrCreateAccount(guildId, userId);
	if (task?.id !== taskId || task.until.getTime() <= now || !(choice >= 0 && choice < optionsOf(task.kind))) {
		throw new UserFacingError("That task is over. Your shift was paid already, and `/work` brings the next one.");
	}
	const outcome = outcomeOf(task, choice, roll);
	if (!(await settleTask(guildId, userId, taskId, new Date(now), outcome))) {
		throw new UserFacingError("You have already answered that one.");
	}
	if (outcome.catches !== undefined) return bringBack(guildId, userId, task, choice, outcome, roll);
	return outcomeText(task, choice, outcome);
}

const optionsOf = (kind: JobTask["kind"]): number => (kind === "patrol" ? PATROLS.length : 3);

/** Puts what a Ranger caught in the bag, and says what it was. */
async function bringBack(
	guildId: string,
	userId: string,
	task: JobTask,
	choice: number,
	{ catches = [], right }: TaskOutcome,
	roll: () => number,
): Promise<string> {
	const { soldFor, news } = await bagCatches(guildId, userId, catches, roll);
	const names = catches.map((entry) => `${entry.emoji} **${entry.name}**`).join(" and ");
	const where =
		task.kind === "tracks"
			? right
				? `${icon("check")} ${task.right} it was. You followed it home and came back with`
				: `${icon("cross")} It was **${task.right.toLowerCase()}**. You ended up at the river, and came back with`
			: `${icon("check")} All quiet at ${(PATROLS[choice] ?? "").toLowerCase()}. You came back with`;
	const kept = soldFor > 0 ? ` Your bag was full, so you got ${formatMesos(soldFor, { bold: true })} for it.` : "";
	return [`${where} ${names}.${kept}`, ...news].join("\n");
}

const WELL: Record<JobTask["kind"], string> = {
	road: "",
	van: "It fits like it was made for it.",
	bug: "Found it. It works, and you even know why.",
	output: "Exactly that.",
	remedy: "They feel better already.",
	course: "Counted right, down to the last one.",
	patrol: "",
	tracks: "",
	fault: "",
};

function outcomeText(task: JobTask, choice: number, { mesos, bait, right }: TaskOutcome): string {
	const extra = `${formatMesos(mesos, { bold: true })} extra`;
	if (task.kind === "road") {
		if (bait > 0)
			return `${BAIT_EMOJI} ${ROADS[choice] ?? ""} it was, and you came back with **${String(bait)} bait**.`;
		if (choice === 0) return `${icon("check")} The main road, no surprises. They tipped you ${extra}.`;
		return right
			? `${icon("check")} The shortcut worked. You were early and got ${extra}.`
			: `${icon("cross")} The shortcut had a cow in it. No tip this time.`;
	}
	if (task.kind === "fault") {
		return right
			? `${icon("check")} That was it. They thanked you with ${BAIT_EMOJI} **${String(bait)} bait** from the boot.`
			: `${icon("cross")} It was **${task.right.toLowerCase()}**. The repair kit is still yours.`;
	}
	return right
		? `${icon("check")} ${WELL[task.kind]} You got ${extra}.`
		: `${icon("cross")} Not quite. It was **${task.right}**. Your pay is safe, and there is another one next shift.`;
}
