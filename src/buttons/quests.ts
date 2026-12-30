import { defineButton } from "@core/button";
import { animatedIcon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { getTuning } from "@database/repositories/tuningRepository";
import {
	announceContract,
	askerOf,
	BAIT_EMOJI,
	claimContract,
	claimGoal,
	claimQuest,
	GOAL_TITLE,
	isQuestTab,
	openQuests,
	questDay,
	PRESTIGE_TITLES,
	type QuestTab,
	questScreen,
	QUESTS_PANEL_ID,
	readContracts,
	readGoal,
	swapToday,
	takePrestige,
	wonTitleText,
} from "@lib/economy";
import { formatMesos } from "@lib/format";

export default defineButton({
	id: QUESTS_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (interaction.guild === null || !interaction.isButton()) return;
		const guildId = interaction.guild.id;
		const userId = interaction.user.id;

		const show = async (tab: QuestTab, note?: string, confirming = false, won?: string): Promise<void> => {
			const now = Date.now();
			const { account, granted, steps } = await openQuests(guildId, userId, now);
			const { questRate } = await getTuning(guildId);
			const goal =
				tab === "goal"
					? {
							goal: await readGoal(guildId, account, now),
							contract: await readContracts(guildId, account, now),
						}
					: {};
			const earned = granted.map((entry) => `${animatedIcon("trophy")} Achievement: **${entry.name}**.`);
			const lines = [note, ...earned, steps].filter((line) => line !== undefined && line !== "");
			await interaction.update(
				questScreen(
					{
						account,
						tab,
						questRate,
						now,
						confirming,
						...goal,
						...(won !== undefined && account.title !== won ? { won } : {}),
						...(lines.length > 0 ? { note: lines.join("\n") } : {}),
					},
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
				const asked = askerOf({ id: questId }, questDay(Date.now()));
				const earned = result.granted.map((entry) => `\n${animatedIcon("trophy")} **${entry.name}** earned.`).join("");
				await show(
					"today",
					(asked === undefined ? "" : `**${asked.name}:** “${asked.thanks}”\n`) +
						`Claimed ${formatMesos(result.reward, { bold: true, icon: "animated" })}.` +
						(result.bonus > 0
							? `\n${animatedIcon("mango")} Every quest done: ${formatMesos(result.bonus, { bold: true })} bonus.`
							: "") +
						earned,
				);
				await announceContract(context.client, interaction.channel, result.contract);
				return;
			}

			case "swap": {
				const [questId = ""] = context.args;
				const into = await swapToday(guildId, userId, questId);
				await show("today", `Swapped. Your new quest is **${into.text}**.`);
				return;
			}

			case "share": {
				const [week = ""] = context.args;
				const reward = await claimGoal(guildId, userId, week);
				await show(
					"goal",
					`Claimed ${formatMesos(reward, { bold: true, icon: "animated" })}.\n${wonTitleText(GOAL_TITLE)}`,
					false,
					GOAL_TITLE,
				);
				return;
			}

			case "help": {
				const [turn = ""] = context.args;
				const { mesos, bait } = await claimContract(guildId, userId, turn);
				await show(
					"goal",
					`Claimed ${formatMesos(mesos, { bold: true, icon: "animated" })} and ${BAIT_EMOJI} **${String(bait)} bait**.`,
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
				const title = PRESTIGE_TITLES[reached];
				await show(
					"prestige",
					`${animatedIcon("star")} You are now prestige **${String(reached)}**. Your money starts again; the boost stays for good.` +
						(title === undefined ? "" : `\n${wonTitleText(title)}`),
					false,
					title,
				);
				return;
			}
		}
	},
});
