import cooldowns from "@commands/economy/subcommands/cooldowns.command";
import { asSubcommand, defineCommand, inGuild } from "@core/command";
import { getGuildTotals, requireAccount } from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { embed, reply } from "@lib/discord";
import { incomeText, petLook, petMeters, petStatus } from "@lib/economy";
import { escapeMarkdown, discordTime, formatMesos, formatNumber, mentionOf } from "@lib/format";

export default defineCommand({
	name: "economy-info",
	description: "Detailed economy information.",
	category: "economy",
	private: true,
	guildOnly: true,
	subcommands: [
		{
			name: "account",
			description: "Everything about one account.",
			options: [{ name: "user", description: "Whose account. Defaults to you.", type: "user" }],
			async run(interaction) {
				const guild = inGuild(interaction);
				const target = interaction.options.getUser("user") ?? interaction.user;
				const account = await requireAccount(guild.id, target.id);

				const tuning = await getTuning(guild.id);
				const pet = account.pet;
				const petLine =
					pet && pet.petId !== null
						? (() => {
								const { happiness, hunger } = petMeters(pet);
								const status = petStatus(happiness, hunger);
								const look = petLook(pet);
								return `${look.emoji} **${look.name}** \u2014 ${status.emoji} ${status.mood}`;
							})()
						: "No pet";

				await reply(interaction, {
					embeds: [
						embed({
							category: "economy",
							icon: "wallet",
							title: `${escapeMarkdown(target.username)}'s account`,
							fields: [
								{ name: "Wallet", value: formatMesos(account.wallet, { bold: true }), inline: true },
								{ name: "Bank", value: formatMesos(account.bank, { bold: true }), inline: true },
								{
									name: "Net worth",
									value: formatMesos(account.wallet + account.bank, { bold: true, icon: true }),
									inline: true,
								},
								{ name: "Job", value: `${account.job} · level ${String(account.jobLevel)}`, inline: true },
								{
									name: "Daily streak",
									value: `${formatNumber(account.dailyStreak)} ${account.dailyStreak === 1 ? "day" : "days"}`,
									inline: true,
								},
								{ name: "Shifts worked", value: formatNumber(account.worked), inline: true },
								{
									name: "Robberies",
									value: `\u2705 ${account.robberySuccess} \u00b7 \u274c ${account.robberyFailed}`,
									inline: true,
								},
								{
									name: "Heists",
									value: `\u2705 ${account.heistSuccess} \u00b7 \u274c ${account.heistFailed}`,
									inline: true,
								},
								{
									name: "House",
									value: account.house ? `${account.house.emoji} ${account.house.name}` : "None",
									inline: true,
								},
								{
									name: `Businesses (${account.businesses.length})`,
									value: account.businesses.map((entry) => `${entry.emoji} ${entry.name}`).join(", ") || "None",
									inline: true,
								},
								{ name: "Pet", value: petLine, inline: true },
								{
									name: "Passive income",
									value: incomeText(account, Date.now(), tuning.passiveRate, tuning.petStrength),
									inline: false,
								},
								{
									name: "Inventory",
									value: account.inventory.length === 0 ? "Empty" : `${String(account.inventory.length)} kinds of item`,
									inline: true,
								},
								{ name: "Account opened", value: discordTime(account.createdAt, "D"), inline: true },
							],
							thumbnail: target.displayAvatarURL(),
						}),
					],
				});
			},
		},
		{
			name: "server",
			description: "Economy totals across this server.",
			async run(interaction) {
				const guild = inGuild(interaction);
				const totals = await getGuildTotals(guild.id);
				const icon = guild.iconURL();

				await reply(interaction, {
					embeds: [
						embed({
							category: "economy",
							icon: "bank",
							title: `${escapeMarkdown(guild.name)}'s economy`,
							fields: [
								{ name: "Accounts", value: formatNumber(totals.accounts), inline: true },
								{ name: "In wallets", value: formatMesos(totals.wallet), inline: true },
								{ name: "In banks", value: formatMesos(totals.bank), inline: true },
								{
									name: "Total in circulation",
									value: formatMesos(totals.wallet + totals.bank, { icon: true }),
									inline: true,
								},
								{
									name: "Average net worth",
									value: formatNumber(
										totals.accounts > 0 ? Math.round((totals.wallet + totals.bank) / totals.accounts) : 0,
									),
									inline: true,
								},
								{
									name: "Richest",
									value: totals.richest ? mentionOf(totals.richest.userId) : "Nobody yet",
									inline: true,
								},
							],
							...(icon === null ? {} : { thumbnail: icon }),
						}),
					],
				});
			},
		},
		asSubcommand(cooldowns),
	],
});
