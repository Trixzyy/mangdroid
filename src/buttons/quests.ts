import { defineButton } from "@core/button";
import { animatedIcon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { getTuning } from "@database/repositories/tuningRepository";
import {
	claimQuest,
	isQuestTab,
	openQuests,
	type QuestTab,
	questScreen,
	QUESTS_PANEL_ID,
	takePrestige,
} from "@lib/economy";
import { formatMesos, mesosText } from "@lib/format";

export default defineButton({
	id: QUESTS_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (interaction.guild === null || !interaction.isButton()) return;
		const guildId = interaction.guild.id;
		const userId = interaction.user.id;

		const show = async (tab: QuestTab, note?: string, confirming = false): Promise<void> => {
			const now = Date.now();
			const { account, granted } = await openQuests(guildId, userId, now);
			const { questRate } = await getTuning(guildId);
			const earned = granted.map((entry) => `${animatedIcon("trophy")} Achievement: **${entry.name}**.`);
			const lines = [note, ...earned].filter((line) => line !== undefined);
			await interaction.update(
				questScreen(
					{ account, tab, questRate, now, confirming, ...(lines.length > 0 ? { note: lines.join("\n") } : {}) },
					userId,
				),
			);
		};

		switch (context.action) {
			case "tab": {
				const [tab] = context.args;
				await show(isQuestTab(tab) ? tab : "today");
				return;
			}

			case "claim": {
				const [questId = ""] = context.args;
				const result = await claimQuest(guildId, userId, questId);
				const earned = result.granted.map((entry) => ` ${animatedIcon("trophy")} **${entry.name}** earned.`).join("");
				await show(
					"today",
					`${animatedIcon("mesos")} Claimed **${mesosText(result.reward)}**.` +
						(result.bonus > 0
							? ` ${animatedIcon("mango")} Every quest done: ${formatMesos(result.bonus, { bold: true })} bonus.`
							: "") +
						earned,
				);
				return;
			}

			case "cancel":
				await show("prestige");
				return;

			case "ask":
				await show("prestige", undefined, true);
				return;

			case "yes": {
				const level = Number.parseInt(context.args[0] ?? "", 10);
				if (!Number.isInteger(level))
					throw new UserFacingError("That prestige button has expired. Open `/quests prestige` again.");
				const reached = await takePrestige(guildId, userId, level);
				await show(
					"prestige",
					`${animatedIcon("star")} You are now prestige **${String(reached)}**. Your money starts again; the boost stays for good.`,
				);
				return;
			}
		}
	},
});
