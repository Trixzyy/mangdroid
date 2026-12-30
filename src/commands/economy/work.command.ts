import { randomInt } from "node:crypto";
import { ECONOMY } from "@config/constants";
import { defineCommand, inGuild } from "@core/command";
import { animatedIcon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import {
	adjustWallet,
	claimCooldown,
	countShift,
	getOrCreateAccount,
	raiseJobLevel,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { embed, groupsOf, iconFact, linesOf, reply } from "@lib/discord";
import {
	boosted,
	careerTitleAt,
	cooldownOf,
	findJob,
	jobLevelFor,
	offerTask,
	petEffects,
	progressNote,
	recordProgress,
	shiftPay,
	taskRow,
	wearTitleRow,
	wonTitleText,
} from "@lib/economy";
import { discordTime, formatDuration, formatMesos, formatNumber } from "@lib/format";

const roll = (): number => randomInt(1_000_000) / 1_000_000;

const SCENARIOS = [
	"You covered a shift and nobody noticed you were on your phone.",
	"You fixed the coffee machine and everyone treated you like a hero.",
	"You finished a rush job ahead of schedule.",
	"You cleared the backlog and got a small bonus.",
	"You worked a double and regret nothing.",
];

export default defineCommand({
	name: "work",
	description: "Works a shift for money.",
	category: "economy",
	private: true,
	guildOnly: true,

	async run(interaction) {
		const guild = inGuild(interaction);
		const account = await getOrCreateAccount(guild.id, interaction.user.id);
		const tuning = await getTuning(guild.id);
		const wait = cooldownOf("work", tuning);
		const now = Date.now();

		if (account.lastWorked !== null) {
			const readyAt = account.lastWorked.getTime() + wait;
			if (now < readyAt) {
				throw new UserFacingError(`You are still tired. Try again in **${formatDuration(readyAt - now)}**.`);
			}
		}

		if (!(await claimCooldown(guild.id, interaction.user.id, "work", account.lastWorked, new Date(now)))) {
			throw new UserFacingError("You have only just started a shift.");
		}

		const job = findJob(account.job.toLowerCase().replace(/\s+/g, "_"));
		const shift = shiftPay(
			job?.basePay ?? randomInt(ECONOMY.workMinPay, ECONOMY.workMaxPay + 1),
			account.jobLevel,
			tuning.payRate,
		);
		const pet = petEffects(account.pet, now, tuning.petStrength);
		const fromPet = boosted(shift.pay, pet) - shift.pay;
		const pay = boosted(shift.pay, pet, account.prestige);
		const fromPrestige = pay - shift.pay - fromPet;

		await adjustWallet(guild.id, interaction.user.id, pay, "shift");
		await countShift(guild.id, interaction.user.id, job?.id);
		const experience = job === undefined ? 0 : (account.careers?.[job.id] ?? 0) + 1;
		const title = job === undefined ? undefined : careerTitleAt(job.id, experience);
		const level = jobLevelFor(account.worked + 1, account.jobLevel);
		const promoted = level > account.jobLevel;
		if (promoted) await raiseJobLevel(guild.id, interaction.user.id, level);
		const note = progressNote(await recordProgress(guild.id, interaction.user.id, "work"));

		const task =
			job === undefined
				? null
				: await offerTask(guild.id, interaction.user.id, { jobId: job.id, experience, pay }, roll, now);

		await reply(interaction, {
			components: [
				...(task === null ? [] : [taskRow(task, interaction.user.id)]),
				...(title === undefined ? [] : [wearTitleRow(title, interaction.user.id)]),
			],
			embeds: [
				embed({
					category: "economy",
					...(job === undefined
						? { icon: "briefcase" as const, title: "Odd jobs" }
						: { emoji: job.emoji, title: job.name }),
					description: groupsOf(
						`You earned ${formatMesos(pay, { bold: true, icon: "animated" })}.`,
						SCENARIOS[randomInt(SCENARIOS.length)],
						promoted &&
							`${animatedIcon("mango")} Promoted to **level ${String(level)}**: every shift now pays ${String(level * 10)}% more.`,
						title !== undefined && wonTitleText(title),
						note,
						linesOf(
							iconFact("clock", "Next shift", discordTime(now + wait, "R")),
							(shift.bonus > 0 || pay > shift.pay) &&
								`-# ${[
									`${formatNumber(shift.base)} base`,
									shift.bonus > 0 && `${formatNumber(shift.bonus)} for level ${String(account.jobLevel)}`,
									fromPet > 0 && pet !== null && `${formatNumber(fromPet)} from ${pet.species.emoji} your pet`,
									fromPrestige > 0 && `${formatNumber(fromPrestige)} for prestige`,
								]
									.filter((part) => part !== false)
									.join(" + ")}`,
						),
					),
				}),
				...(task === null
					? []
					: [
							embed({
								category: "economy",
								title: "On this shift",
								description: `${task.question}\n\n-# Extra pay, until ${discordTime(task.until, "t")}. Nothing is lost if you leave it.`,
							}),
						]),
			],
		});
	},
});
