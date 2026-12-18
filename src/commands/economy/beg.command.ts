import { ECONOMY } from "@config/constants";
import { defineCommand, inGuild } from "@core/command";
import { plainIcon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import {
	adjustWallet,
	claimCooldown,
	getOrCreateAccount,
	incrementCounters,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { embed, reply } from "@lib/discord";
import { begPay, cooldownOf } from "@lib/economy";
import { formatDuration, formatMesos } from "@lib/format";

export default defineCommand({
	name: "beg",
	description: "Asks strangers for spare change.",
	category: "economy",
	private: true,
	guildOnly: true,

	async run(interaction) {
		const guild = inGuild(interaction);
		const account = await getOrCreateAccount(guild.id, interaction.user.id);
		const tuning = await getTuning(guild.id);
		const wait = cooldownOf("beg", tuning);
		const now = Date.now();

		if (account.lastBegged !== null) {
			const readyAt = account.lastBegged.getTime() + wait;
			if (now < readyAt) {
				throw new UserFacingError(`Give it a rest. Try again in **${formatDuration(readyAt - now)}**.`);
			}
		}

		if (!(await claimCooldown(guild.id, interaction.user.id, "beg", account.lastBegged, new Date(now)))) {
			throw new UserFacingError("You only just asked. Give it a few minutes.");
		}

		const wealthy = account.wallet + account.bank >= ECONOMY.begWealthLine;
		const amount = begPay(account.wallet + account.bank, Math.random(), tuning.payRate);
		if (amount > 0) await adjustWallet(guild.id, interaction.user.id, amount);
		await incrementCounters(guild.id, interaction.user.id, { begged: 1 });

		await reply(interaction, {
			embeds: [
				embed({
					category: "economy",
					title: `${plainIcon("mesos")} Begging`,
					description:
						amount > 0
							? `Someone took pity on you and handed over ${formatMesos(amount, { bold: true })}.`
							: wealthy
								? `Nobody gives spare change to someone with ${formatMesos(ECONOMY.begWealthLine, { bold: true })} or more. Try \`/work\` instead.`
								: "Nobody gave you anything. Better luck next time.",
					footer: `You can beg again in ${formatDuration(wait)}.`,
				}),
			],
		});
	},
});
