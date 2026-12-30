import { randomBytes } from "node:crypto";
import { type ActionRowBuilder, ButtonStyle, type MessageActionRowComponentBuilder } from "discord.js";
import { CAREERS } from "@config/constants";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { type JobTask } from "@database/models/economy.schema";
import { getOrCreateAccount, saveTask, settleTask } from "@database/repositories/economyRepository";
import { button, row } from "@lib/discord/components.util";
import { type MadeTask, makeTask, outcomeOf, ROADS, type TaskOutcome } from "@lib/economy/careers.util";
import { WORK_ID } from "@lib/economy/economy.constants";
import { BAIT_EMOJI } from "@lib/economy/gathering.util";
import { formatMesos } from "@lib/format/format.util";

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
	if (task?.id !== taskId || task.until.getTime() <= now || !(choice >= 0 && choice <= 2)) {
		throw new UserFacingError("That task is over. Your shift was paid already, and `/work` brings the next one.");
	}
	const outcome = outcomeOf(task, choice, roll);
	if (!(await settleTask(guildId, userId, taskId, new Date(now), outcome))) {
		throw new UserFacingError("You have already answered that one.");
	}
	return outcomeText(task, choice, outcome);
}

const WELL: Record<JobTask["kind"], string> = {
	road: "",
	van: "It fits like it was made for it.",
	bug: "Found it. It works, and you even know why.",
	output: "Exactly that.",
	remedy: "They feel better already.",
	course: "Counted right, down to the last one.",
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
	return right
		? `${icon("check")} ${WELL[task.kind]} You got ${extra}.`
		: `${icon("cross")} Not quite. It was **${task.right}**. Your pay is safe, and there is another one next shift.`;
}
