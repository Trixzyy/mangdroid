import { randomInt } from "node:crypto";
import { EmbedBuilder } from "discord.js";
import { defineButton } from "@core/button";
import { answerTask, WORK_ID, withOutcome } from "@lib/economy";

/** The three buttons under a shift. The message keeps what the shift paid and any other button, and loses these. */
export default defineButton({
	id: WORK_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (interaction.guild === null || !interaction.isButton()) return;
		const [taskId = "", choice = ""] = context.args;
		const outcome = await answerTask(
			interaction.guild.id,
			interaction.user.id,
			taskId,
			Number.parseInt(choice, 10),
			() => randomInt(1_000_000) / 1_000_000,
		);
		const [shift] = interaction.message.embeds;
		await interaction.update({
			embeds: [EmbedBuilder.from(shift ?? {}).setDescription(withOutcome(shift?.description ?? "", outcome))],
			components: interaction.message.components.filter(
				(line) =>
					!("components" in line) ||
					!line.components.some((part) => "customId" in part && part.customId?.startsWith(`${WORK_ID}:do:`) === true),
			),
		});
	},
});
