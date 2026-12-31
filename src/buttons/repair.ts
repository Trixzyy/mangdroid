import { type ButtonInteraction, MessageFlags } from "discord.js";
import { defineButton } from "@core/button";
import { lookAtAccount } from "@database/repositories/economyRepository";
import { sayInPublic } from "@lib/discord";
import { REPAIR_ID, repairScreen, useKit, type Workbench } from "@lib/economy";
import { mentionOf } from "@lib/format";

/** Whose tools to show; somebody who left the server still has a name while Discord knows them. */
async function benchOf(interaction: ButtonInteraction, guildId: string, targetId: string): Promise<Workbench> {
	const tools = await lookAtAccount(guildId, targetId);
	if (targetId === interaction.user.id) return { userId: targetId, tools };
	const user = await interaction.client.users.fetch(targetId);
	return { userId: targetId, name: user.username, tools };
}

export default defineButton({
	id: REPAIR_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (interaction.guild === null || !interaction.isButton()) return;
		const guildId = interaction.guild.id;
		const userId = interaction.user.id;

		if (context.action === "open") {
			const { kits = 0 } = await lookAtAccount(guildId, userId);
			const bench = await benchOf(interaction, guildId, userId);
			await interaction.reply({
				...repairScreen(kits, bench, userId, Date.now()),
				flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
			});
			return;
		}

		if (context.action !== "use") return;
		const [itemId = "", targetId = userId] = context.args;
		const tool = await useKit(guildId, userId, targetId, itemId);
		const { kits = 0 } = await lookAtAccount(guildId, userId);
		const bench = await benchOf(interaction, guildId, targetId);
		const what = `${tool.emoji} **${tool.name}**`;
		const whose = bench.name === undefined ? "Your" : "Their";
		await interaction.update(
			repairScreen(kits, bench, userId, Date.now(), `${whose} ${what} is good for **${String(tool.left)}** more.`),
		);
		if (targetId !== userId) {
			await sayInPublic(
				context.client,
				interaction.channel,
				`${mentionOf(userId)} repaired ${mentionOf(targetId)}'s ${what}. It is good for **${String(tool.left)}** more.`,
			);
		}
	},
});
