import { randomInt } from "node:crypto";
import { strings } from "@config/strings";
import { type TestifyClient } from "@core/client";
import { defineCommand, inGuild } from "@core/command";
import { type CommandInput } from "@core/command";
import { UserFacingError } from "@core/errors";
import { lookAtAccount } from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { embed, reply } from "@lib/discord";
import {
	ACTIVITY_EMOJI,
	type Activity,
	announceContract,
	announceGoal,
	bagScreen,
	chooseSpot,
	collectionScreen,
	gather,
	gatherText,
	repairScreen,
	scoutScreen,
	sellBag,
	SPOTS,
	spotScreen,
	startScout,
	titleWonBy,
	wearTitleRow,
} from "@lib/economy";
import { discordTime, formatMesos, formatNumber } from "@lib/format";

const roll = (): number => randomInt(1_000_000) / 1_000_000;

const TITLES: Record<Activity, string> = { fish: "Fishing", hunt: "Hunting" };

async function goGathering(interaction: CommandInput, client: TestifyClient, activity: Activity): Promise<void> {
	const guild = inGuild(interaction);
	const result = await gather(guild.id, interaction.user.id, activity, roll);
	const { gatherRate } = await getTuning(guild.id);
	const title = titleWonBy(result);

	await reply(interaction, {
		embeds: [
			embed({
				category: "economy",
				emoji: ACTIVITY_EMOJI[activity],
				title: TITLES[activity],
				description: `${gatherText(result, gatherRate)}\n\nNext: ${discordTime(result.readyAt, "R")}`,
			}),
		],
		...(title === undefined ? {} : { components: [wearTitleRow(title, interaction.user.id)] }),
	});
	await announceGoal(client, interaction.channel, result.news?.goalReached);
	await announceContract(client, interaction.channel, result.news?.contract);
}

export default defineCommand({
	name: "gather",
	description: "Fish, hunt and scout for things to sell.",
	category: "economy",
	private: true,
	guildOnly: true,
	subcommands: [
		{
			name: "fish",
			description: "Casts a line. Needs a rod.",
			aliases: ["fish", "cast"],
			options: [
				{
					name: "spot",
					description: "Where to cast. You stay there until you pick another.",
					type: "string",
					choices: SPOTS.map((spot) => ({ name: spot.name, value: spot.id })),
				},
			],
			async run(interaction, client) {
				const spot = interaction.options.getString("spot");
				if (spot !== null) await chooseSpot(inGuild(interaction).id, interaction.user.id, spot);
				await goGathering(interaction, client, "fish");
			},
		},
		{
			name: "spots",
			description: "Shows the places to fish and what is biting in each right now.",
			aliases: ["spots"],
			async run(interaction) {
				const guild = inGuild(interaction);
				const account = await lookAtAccount(guild.id, interaction.user.id);
				await reply(interaction, spotScreen(account, interaction.user.id, Date.now()));
			},
		},
		{
			name: "hunt",
			description: "Goes hunting. Needs a rifle.",
			aliases: ["hunt"],
			async run(interaction, client) {
				await goGathering(interaction, client, "hunt");
			},
		},
		{
			name: "scout",
			description: "Picks one of a few places to search. No tool needed.",
			aliases: ["scout", "explore"],
			async run(interaction) {
				const guild = inGuild(interaction);
				const start = await startScout(guild.id, interaction.user.id, roll);
				await reply(interaction, scoutScreen(start.places, start.offeredAt, interaction.user.id));
			},
		},
		{
			name: "bag",
			description: "Shows what you have caught, to sell a kind at a time.",
			aliases: ["bag"],
			async run(interaction) {
				const guild = inGuild(interaction);
				const account = await lookAtAccount(guild.id, interaction.user.id);
				const { gatherRate } = await getTuning(guild.id);
				await reply(
					interaction,
					bagScreen(account.bag, gatherRate, interaction.user.id, 0, undefined, account.bait ?? 0),
				);
			},
		},
		{
			name: "collection",
			description: "Every catch you have found, your record size of each, and what is missing.",
			aliases: ["collection"],
			async run(interaction) {
				const guild = inGuild(interaction);
				const account = await lookAtAccount(guild.id, interaction.user.id);
				await reply(interaction, collectionScreen(account, interaction.user.id));
			},
		},
		{
			name: "repair",
			description: "Uses a Mechanic's repair kit on your rod or rifle, or a friend's.",
			aliases: ["repair"],
			options: [{ name: "user", description: "Whose tools to repair. Defaults to you.", type: "user" }],
			async run(interaction) {
				const guild = inGuild(interaction);
				const target = interaction.options.getUser("user") ?? interaction.user;
				if (target.bot) throw new UserFacingError(strings.economy.botTarget);
				const { kits = 0 } = await lookAtAccount(guild.id, interaction.user.id);
				const bench = {
					userId: target.id,
					...(target.id === interaction.user.id ? {} : { name: target.username }),
					tools: await lookAtAccount(guild.id, target.id),
				};
				await reply(interaction, repairScreen(kits, bench, interaction.user.id, Date.now()));
			},
		},
		{
			name: "sell",
			description: "Sells everything in your bag.",
			async run(interaction) {
				const guild = inGuild(interaction);
				const { sold, coins, note } = await sellBag(guild.id, interaction.user.id);

				await reply(interaction, {
					embeds: [
						embed({
							category: "economy",
							icon: "moneybag",
							title: "Sold",
							description:
								sold === 0
									? "Your bag is empty. `/gather fish` and `/gather hunt` fill it."
									: `You sold **${formatNumber(sold)}** catch${sold === 1 ? "" : "es"} for ${formatMesos(coins, { bold: true })}.${note === "" ? "" : `\n\n${note}`}`,
						}),
					],
				});
			},
		},
	],
});
