import { PermissionFlagsBits } from "discord.js";
import { strings } from "@config/strings";
import { asMember, defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { getGuildTotals } from "@database/repositories/economyRepository";
import { getStash } from "@database/repositories/mangoStashRepository";
import { getGoal } from "@database/repositories/serverGoalRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { reply, successEmbed } from "@lib/discord";
import {
	closeAccountPanel,
	goalWeek,
	readStats,
	readToday,
	requireClosable,
	sellShopRole,
	serverEconomyCard,
	tuningPanel,
	withdrawShopRole,
} from "@lib/economy";
import { escapeMarkdown, formatMesos } from "@lib/format";
import { SHOP_ROLE_LIMITS } from "@testify/shared";

export default defineCommand({
	name: "economy",
	description: "What to do today, your stats, this server's totals, and the settings.",
	category: "economy",
	private: true,
	aliases: ["eco", "economy-info"],
	prefixDefault: "today",
	guildOnly: true,
	subcommands: [
		{
			name: "today",
			description: "What is ready now with a button for each, your quests, and what to aim for next.",
			aliases: ["cooldowns", "cd"],
			formerly: ["cooldowns"],
			async run(interaction) {
				const guild = inGuild(interaction);
				await reply(interaction, await readToday(guild.id, interaction.user.id));
			},
		},
		{
			name: "stats",
			description: "Your economy life at a glance: worth, job, streak, pet and what you own.",
			options: [{ name: "user", description: "Whose stats. Defaults to you.", type: "user" }],
			formerly: ["account", "create", "status"],
			async run(interaction) {
				const guild = inGuild(interaction);
				const target = interaction.options.getUser("user") ?? interaction.user;
				if (target.bot) throw new UserFacingError(strings.economy.botTarget);
				await reply(interaction, await readStats(guild.id, target, interaction.user.id));
			},
		},
		{
			name: "server",
			description: "How much money there is in this server, and who has the most.",
			async run(interaction) {
				const guild = inGuild(interaction);
				const [totals, stash, goal] = await Promise.all([
					getGuildTotals(guild.id),
					getStash(guild.id),
					getGoal(guild.id, goalWeek(Date.now())),
				]);
				await reply(
					interaction,
					serverEconomyCard({ name: guild.name, iconUrl: guild.iconURL() }, { ...totals, stash, goal }),
				);
			},
		},
		{
			name: "delete",
			description: "Close your account and erase your balance.",
			async run(interaction) {
				const guild = inGuild(interaction);
				const account = await requireClosable(guild.id, interaction.user.id);
				await reply(interaction, closeAccountPanel(account, interaction.user.id));
			},
		},
		{
			name: "settings",
			description: "Sets this server's pay, starting money, robbing and XP rate.",
			permissions: [PermissionFlagsBits.ManageGuild],
			async run(interaction) {
				const guild = inGuild(interaction);
				await reply(interaction, tuningPanel(await getTuning(guild.id), interaction.user.id));
			},
		},
		{
			name: "shop-role",
			description: "Puts a role on sale in the shop, changes its price, or takes it off with a price of 0.",
			permissions: [PermissionFlagsBits.ManageRoles],
			options: [
				{ name: "role", description: "The role to sell.", type: "role", required: true },
				{
					name: "price",
					description: "What it costs. 0 takes it off sale.",
					type: "integer",
					required: true,
					min: 0,
					max: SHOP_ROLE_LIMITS.maxPrice,
				},
			],
			async run(interaction) {
				const guild = inGuild(interaction);
				const role = interaction.options.getRole("role", true);
				const price = interaction.options.getInteger("price", true);
				const actor = asMember(interaction);

				if (price === 0) {
					await withdrawShopRole(guild, actor, role.id);
					await reply(interaction, {
						embeds: [successEmbed(`**${escapeMarkdown(role.name)}** is no longer for sale.`)],
					});
					return;
				}

				await sellShopRole(guild, actor, role.id, price, interaction.user.id);
				await reply(interaction, {
					embeds: [
						successEmbed(
							`**${escapeMarkdown(role.name)}** is on sale in the shop for ${formatMesos(price, { bold: true })}.`,
						),
					],
				});
			},
		},
	],
});
