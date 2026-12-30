import { defineCommand, inGuild } from "@core/command";
import { type CommandInput } from "@core/command";
import { icon } from "@core/emoji";
import { getTuning } from "@database/repositories/tuningRepository";
import { linesOf, reply } from "@lib/discord";
import { openQuests, type QuestTab, questScreen, readContracts, readGoal } from "@lib/economy";

async function showTab(interaction: CommandInput, tab: QuestTab): Promise<void> {
	const guild = inGuild(interaction);
	const now = Date.now();
	const { account, granted, steps } = await openQuests(guild.id, interaction.user.id, now);
	const { questRate } = await getTuning(guild.id);
	const goal =
		tab === "goal"
			? {
					goal: await readGoal(guild.id, account, now),
					contract: await readContracts(guild.id, account, now),
				}
			: {};
	const note = linesOf(...granted.map((entry) => `${icon("trophy")} Achievement: **${entry.name}**.`), steps);
	await reply(
		interaction,
		questScreen({ account, tab, questRate, now, ...goal, ...(note !== "" ? { note } : {}) }, interaction.user.id),
	);
}

export default defineCommand({
	name: "quests",
	description: "Today's quests, the server's weekly goal, your achievements and prestige.",
	category: "economy",
	private: true,
	guildOnly: true,
	prefixDefault: "today",
	subcommands: [
		{
			name: "first-steps",
			description: "Eight small goals to get you going, each with a reward.",
			aliases: ["firststeps"],
			async run(interaction) {
				await showTab(interaction, "first");
			},
		},
		{
			name: "today",
			description: "Shows today's three quests, to claim once done.",
			aliases: ["quest"],
			async run(interaction) {
				await showTab(interaction, "today");
			},
		},
		{
			name: "goal",
			description: "The server's weekly goal and its town contract, to claim your part.",
			aliases: ["goal", "contract"],
			async run(interaction) {
				await showTab(interaction, "goal");
			},
		},
		{
			name: "achievements",
			description: "Shows every achievement and how close you are.",
			aliases: ["achievements", "badges"],
			async run(interaction) {
				await showTab(interaction, "badges");
			},
		},
		{
			name: "prestige",
			description: "Trades your money and properties for a lasting boost.",
			aliases: ["prestige"],
			async run(interaction) {
				await showTab(interaction, "prestige");
			},
		},
	],
});
