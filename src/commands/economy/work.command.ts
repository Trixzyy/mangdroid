import { randomInt } from "node:crypto";
import { DAY_MS, ECONOMY, KITS } from "@config/constants";
import { customId } from "@core/button";
import { defineCommand, inGuild } from "@core/command";
import { animatedIcon, icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import {
	adjustWallet,
	claimCooldown,
	claimEarlyShift,
	countShift,
	getOrCreateAccount,
	giveKit,
	raiseJobLevel,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { button, embed, groupsOf, iconFact, linesOf, reply, row } from "@lib/discord";
import {
	announceContract,
	boosted,
	careerTitleAt,
	coffeeBreakAt,
	cooldownOf,
	facilityLevel,
	findJob,
	jobLevelFor,
	offerTask,
	petEffects,
	progressNote,
	recordProgress,
	REPAIR_ID,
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

	async run(interaction, client) {
		const guild = inGuild(interaction);
		const account = await getOrCreateAccount(guild.id, interaction.user.id);
		const tuning = await getTuning(guild.id);
		const wait = cooldownOf("work", tuning);
		const now = Date.now();

		const readyAt = account.lastWorked === null ? 0 : account.lastWorked.getTime() + wait;
		const early = now < readyAt;
		if (early) {
			const breakAt = coffeeBreakAt(account, readyAt);
			if (breakAt === null || now < breakAt) {
				throw new UserFacingError(
					`You are still tired. Try again in **${formatDuration((breakAt ?? readyAt) - now)}**` +
						(breakAt === null ? "." : ", when your Coffee break lets you start early."),
				);
			}
		}

		const claimed = early
			? await claimEarlyShift(
					guild.id,
					interaction.user.id,
					{
						lastWorked: account.lastWorked,
						earlyShift: account.earlyShift ?? null,
						facility: facilityLevel(account.businesses, "coffee_shop"),
					},
					new Date(now),
				)
			: await claimCooldown(guild.id, interaction.user.id, "work", account.lastWorked, new Date(now));
		if (!claimed) {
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
		const news = await recordProgress(guild.id, interaction.user.id, "work");
		const note = progressNote(news);

		const task =
			job === undefined
				? null
				: await offerTask(guild.id, interaction.user.id, { jobId: job.id, experience, pay }, roll, now);

		const kit = job?.id === "mechanic" && (await giveKit(guild.id, interaction.user.id, KITS.held));
		const kits = job?.id === "mechanic" ? Math.min(KITS.held, (account.kits ?? 0) + (kit ? 1 : 0)) : 0;

		await reply(interaction, {
			components: [
				...(task === null ? [] : [taskRow(task, interaction.user.id)]),
				...(kits > 0
					? [row(button({ id: customId(REPAIR_ID, "open", interaction.user.id), label: "Choose what to repair" }))]
					: []),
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
						early &&
							`${icon("clock")} Your Coffee break let you start **${formatDuration(readyAt - now)}** early. The next one is ${discordTime(now + DAY_MS, "R")}.`,
						kits > 0 &&
							`${icon("wrench")} ${kit ? "You finished with a **repair kit** left over" : "You already hold as many **repair kits** as you can, so use one"}: ${String(kits)} of ${String(KITS.held)}.`,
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
		await announceContract(client, interaction.channel, news.contract);
	},
});
