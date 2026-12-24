import { BOUNTIES } from "@config/constants";
import { strings } from "@config/strings";
import { defineCommand, inGuild } from "@core/command";
import { icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { listBounties, setRaidMessage } from "@database/repositories/bountyRepository";
import { reply, successEmbed } from "@lib/discord";
import {
	beginRaid,
	bountyBoard,
	bountyNotice,
	placeBounty,
	raidForming,
	raidTimer,
	raidView,
	playRaid,
	requireBounties,
} from "@lib/economy";
import { formatNumber } from "@lib/format";

const BOARD_SIZE = 10;

export default defineCommand({
	name: "bounty",
	description: "Puts money on a rich member, and raids their bank with a crew.",
	category: "economy",
	guildOnly: true,
	prefixDefault: "list",
	subcommands: [
		{
			name: "place",
			description: "Adds to the bounty on a member, from your wallet. They are not told who.",
			private: true,
			options: [
				{ name: "user", description: "Who to put the bounty on.", type: "user", required: true },
				{
					name: "amount",
					description: `How much to add, from ${formatNumber(BOUNTIES.minAmount)}.`,
					type: "integer",
					required: true,
					min: BOUNTIES.minAmount,
					max: 10_000_000,
				},
			],
			async run(interaction, client) {
				const guild = inGuild(interaction);
				await requireBounties(guild.id);
				const target = interaction.options.getUser("user", true);
				if (target.bot) throw new UserFacingError(strings.economy.botTarget);

				const amount = interaction.options.getInteger("amount", true);
				const record = await placeBounty({
					guildId: guild.id,
					posterId: interaction.user.id,
					targetId: target.id,
					amount,
				});

				await client.users
					.send(target.id, { content: bountyNotice(guild.name, amount, record.pot), allowedMentions: { parse: [] } })
					.catch(() => undefined);
				await reply(interaction, {
					embeds: [
						successEmbed(
							`${icon("target")} You added **${formatNumber(amount)}** to the bounty on <@${target.id}>. The pot is now **${formatNumber(record.pot)}**.\n` +
								"They have been told there is a bounty on them, but not by whom. You cannot join a raid on them yourself.",
						),
					],
					allowedMentions: { parse: [] },
				});
			},
		},
		{
			name: "list",
			description: "Shows who is wanted in this server and for how much.",
			async run(interaction) {
				const guild = inGuild(interaction);
				await reply(interaction, {
					embeds: [bountyBoard(await listBounties(guild.id, BOARD_SIZE))],
					allowedMentions: { parse: [] },
				});
			},
		},
		{
			name: "raid",
			description: "Opens a crew to raid a wanted member's bank.",
			options: [{ name: "user", description: "Who to raid.", type: "user", required: true }],
			async run(interaction, client) {
				const guild = inGuild(interaction);
				await requireBounties(guild.id);
				const channelId = interaction.channel?.id;
				if (channelId === undefined) throw new UserFacingError("Start a raid in a channel of this server.");

				const target = interaction.options.getUser("user", true);
				const record = await beginRaid({
					guildId: guild.id,
					channelId,
					leaderId: interaction.user.id,
					targetId: target.id,
				});

				// The target alone is pinged, so they have the window to answer.
				await reply(interaction, { ...raidForming(raidView(record)), allowedMentions: { users: [target.id] } });
				await setRaidMessage(guild.id, target.id, (await interaction.fetchReply()).id);

				client.timers.after(raidTimer(guild.id, target.id), BOUNTIES.joinWindowMs, () =>
					playRaid(client, guild.id, target.id),
				);
			},
		},
	],
});
