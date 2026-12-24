import { type ColorResolvable, type User } from "discord.js";
import { ECONOMY } from "@config/constants";
import type { IconName } from "@config/icons";
import { strings } from "@config/strings";
import { theme } from "@config/theme";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import {
	adjustWallet,
	claimCooldown,
	debitWallet,
	findAccount,
	getOrCreateAccount,
	incrementCounters,
	removeInventoryItem,
} from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { embed, reply } from "@lib/discord";
import { cooldownOf, petEffects, planRobbery } from "@lib/economy";
import { discordTime, escapeMarkdown, formatDuration, formatMesos } from "@lib/format";

interface Told {
	icon: IconName;
	title: string;
	line: string;
	result: string;
	colour: ColorResolvable;
	wallet: number | null;
}

function robberyEmbed(robber: User, target: User, told: Told, nextTry: number) {
	return embed({
		colour: told.colour,
		author: { name: robber.username, iconURL: robber.displayAvatarURL() },
		icon: told.icon,
		title: told.title,
		description: told.line,
		thumbnail: target.displayAvatarURL(),
		fields: [
			{ name: "Target", value: `<@${target.id}> · **@${escapeMarkdown(target.username)}**`, inline: true },
			{ name: "Result", value: told.result, inline: true },
			...(told.wallet === null ? [] : [{ name: "Your wallet", value: formatMesos(told.wallet), inline: true }]),
			{ name: "Next try", value: discordTime(nextTry, "R"), inline: true },
		],
	});
}

export default defineCommand({
	name: "rob",
	description: "Tries to rob another member's wallet.",
	category: "economy",
	guildOnly: true,
	options: [{ name: "user", description: "Who to rob.", type: "user", required: true }],

	async run(interaction) {
		const guild = inGuild(interaction);
		const target = interaction.options.getUser("user", true);

		const tuning = await getTuning(guild.id);
		if (!tuning.robbing) {
			throw new UserFacingError("Robbing is switched off in this server.");
		}
		if (target.id === interaction.user.id) throw new UserFacingError(strings.economy.selfTarget);
		if (target.bot) throw new UserFacingError(strings.economy.botTarget);

		const account = await getOrCreateAccount(guild.id, interaction.user.id);
		const wait = cooldownOf("rob", tuning);
		const now = Date.now();

		if (account.lastRobbed !== null) {
			const readyAt = account.lastRobbed.getTime() + wait;
			if (now < readyAt) {
				throw new UserFacingError(`Lay low for **${formatDuration(readyAt - now)}** first.`);
			}
		}

		const victim = await findAccount(guild.id, target.id);
		if (!victim) throw new UserFacingError(strings.economy.targetNoAccount(escapeMarkdown(target.username)));
		if (victim.wallet < ECONOMY.robMinTargetWallet) {
			throw new UserFacingError(`${escapeMarkdown(target.username)} does not have enough on them to be worth robbing.`);
		}

		if (!(await claimCooldown(guild.id, interaction.user.id, "rob", account.lastRobbed, new Date(now)))) {
			throw new UserFacingError("You are already in the middle of a robbery.");
		}
		const nextTry = now + wait;
		const name = `**${escapeMarkdown(target.displayName)}**`;
		const send = async (told: Told): Promise<void> => {
			await reply(interaction, {
				embeds: [robberyEmbed(interaction.user, target, told, nextTry)],
				allowedMentions: { parse: [] },
			});
		};

		// Consumed atomically, so two simultaneous robberies cannot both spend one padlock.
		const padlocked = await removeInventoryItem(guild.id, target.id, "padlock", 1);
		if (padlocked) {
			await incrementCounters(guild.id, interaction.user.id, { robberyFailed: 1 });
			await send({
				icon: "lock",
				title: `${escapeMarkdown(target.displayName)}'s padlock held`,
				line: `You went for ${name}'s wallet, but their padlock held. It broke in the process, so next time it will not.`,
				result: "Nothing taken, nothing lost",
				colour: theme.colours.warning,
				wallet: null,
			});
			return;
		}

		const plan = planRobbery({ robber: account.wallet, target: victim.wallet });
		const line = (amount: number): string =>
			plan.line.replaceAll("{amount}", formatMesos(amount)).replaceAll("{target}", () => name);

		if (plan.rule.success) {
			const guard = petEffects(victim.pet, now, tuning.petStrength);
			const stopped = guard === null ? 0 : Math.floor(plan.amount * guard.guardShare);
			const amount = plan.amount - stopped;
			const taken = amount <= 0 || (await debitWallet(guild.id, target.id, amount));
			if (!taken)
				throw new UserFacingError(`${escapeMarkdown(target.username)} emptied their wallet before you got there.`);

			const after = await adjustWallet(guild.id, interaction.user.id, amount);
			await incrementCounters(guild.id, interaction.user.id, { robberySuccess: 1 });
			await send({
				icon: "moneybag",
				title: `You robbed ${escapeMarkdown(target.displayName)}`,
				line:
					line(amount) +
					(stopped > 0 && guard !== null
						? `\n-# ${guard.species.emoji} Their pet chased you off before you took another ${formatMesos(stopped, { bold: true })}.`
						: ""),
				result: `+${formatMesos(amount, { icon: true })}`,
				colour: theme.colours.success,
				wallet: after.wallet,
			});
			return;
		}

		// A fine is taken only if the wallet still holds it; one spent since the robbery began costs nothing.
		const paid = plan.amount > 0 ? await debitWallet(guild.id, interaction.user.id, plan.amount) : null;
		const lost = paid === null ? 0 : plan.amount;
		if (lost > 0 && plan.rule.toTarget === true) await adjustWallet(guild.id, target.id, lost);
		await incrementCounters(guild.id, interaction.user.id, { robberyFailed: 1 });

		await send({
			icon: "alarm",
			title: `Your robbery of ${escapeMarkdown(target.displayName)} failed`,
			line:
				lost > 0 || plan.amount === 0
					? line(lost)
					: `${line(0)}\n-# Your wallet was already empty, so it cost you nothing.`,
			result:
				lost > 0
					? `−${formatMesos(lost)}${plan.rule.toTarget === true ? ` to ${escapeMarkdown(target.displayName)}` : ""}`
					: "Nothing lost",
			colour: lost > 0 ? theme.colours.error : theme.colours.warning,
			wallet: paid?.wallet ?? null,
		});
	},
});
