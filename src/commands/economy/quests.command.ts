import { defineCommand, inGuild } from "@core/command";
import { type CommandInput } from "@core/command";
import { icon } from "@core/emoji";
import { getTuning } from "@database/repositories/tuningRepository";
import { reply } from "@lib/discord";
import { openQuests, type QuestTab, questScreen } from "@lib/economy";

async function showTab(interaction: CommandInput, tab: QuestTab): Promise<void> {
	const guild = inGuild(interaction);
	const now = Date.now();
	const { account, granted } = await openQuests(guild.id, interaction.user.id, now);
	const { questRate } = await getTuning(guild.id);
	const note = granted.map((entry) => `${icon("trophy")} Achievement: **${entry.name}**.`).join("\n");
	await reply(
		interaction,
		questScreen({ account, tab, questRate, now, ...(note !== "" ? { note } : {}) }, interaction.user.id),
	);
}

export default defineCommand({
	name: "quests",
	description: "Today's quests, your achievements and prestige.",
	category: "economy",
	private: true,
	guildOnly: true,
	prefixDefault: "today",
	subcommands: [
		{
			name: "today",
			description: "Shows today's three quests, to claim once done.",
			aliases: ["quest"],
			async run(interaction) {
				await showTab(interaction, "today");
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
