import { randomInt } from "node:crypto";
import { defineButton } from "@core/button";
import { embed } from "@lib/discord";
import { answerTask, WORK_ID } from "@lib/economy";

/** The three buttons under a shift. The message keeps what the shift paid and loses its buttons. */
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
		await interaction.update({
			embeds: [...interaction.message.embeds.slice(0, 1), embed({ category: "economy", description: outcome })],
			components: [],
		});
	},
});
