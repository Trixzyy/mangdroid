import { randomInt } from "node:crypto";
import { ECONOMY } from "@config/constants";
import { defineCommand, inGuild } from "@core/command";
import { animatedIcon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import {
	adjustWallet,
	claimCooldown,
	getOrCreateAccount,
	incrementCounters,
	raiseJobLevel,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { embed, reply } from "@lib/discord";
import {
	boosted,
	cooldownOf,
	findJob,
	jobLevelFor,
	petEffects,
	progressNote,
	recordProgress,
	shiftPay,
} from "@lib/economy";
import { discordTime, formatDuration, formatMesos } from "@lib/format";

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

		await adjustWallet(guild.id, interaction.user.id, pay);
		await incrementCounters(guild.id, interaction.user.id, { worked: 1, hoursWorked: 1 });
		const level = jobLevelFor(account.worked + 1, account.jobLevel);
		const promoted = level > account.jobLevel;
		if (promoted) await raiseJobLevel(guild.id, interaction.user.id, level);
		const note = progressNote(await recordProgress(guild.id, interaction.user.id, "work"));

		await reply(interaction, {
			embeds: [
				embed({
					category: "economy",
					...(job === undefined
						? { icon: "moneybag" as const, title: "Odd jobs" }
						: { title: `${job.emoji} ${job.name}` }),
					description:
						`${SCENARIOS[randomInt(SCENARIOS.length)]}\n\nYou earned ${formatMesos(pay, { bold: true, icon: "animated" })}.` +
						(promoted
							? `\n\n${animatedIcon("mango")} Promoted to **level ${String(level)}**: every shift now pays ${String(level * 10)}% more.`
							: "") +
						(note === "" ? "" : `\n\n${note}`),
					fields: [
						{ name: "Base pay", value: formatMesos(shift.base), inline: true },
						{ name: `Level ${String(account.jobLevel)} bonus`, value: formatMesos(shift.bonus), inline: true },
						...(fromPet > 0 && pet !== null
							? [{ name: `${pet.species.emoji} Pet boost`, value: `+${formatMesos(fromPet)}`, inline: true }]
							: []),
						...(fromPrestige > 0 ? [{ name: "Prestige", value: `+${formatMesos(fromPrestige)}`, inline: true }] : []),
						{ name: "Next shift", value: discordTime(now + wait, "R"), inline: true },
					],
				}),
			],
		});
	},
});
