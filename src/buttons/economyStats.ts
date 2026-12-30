import { defineButton } from "@core/button";
import { toError } from "@core/errors";
import { markEconomyActive } from "@database/repositories/economyRepository";
import { runFromButton } from "@lib/bot";
import { isTodayRun, readStats, readToday, STATS_PANEL_ID, TODAY_RUNS } from "@lib/economy";

export default defineButton({
	id: STATS_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (interaction.guild === null || !interaction.isButton()) return;
		const { guild, user } = interaction;

		if (context.action === "stats") {
			await interaction.update(await readStats(guild.id, user, user.id));
			return;
		}
		if (context.action !== "run") {
			// "cooldowns" is on messages from before this screen took that one's place.
			await interaction.update(await readToday(guild.id, user.id));
			return;
		}

		const [key] = context.args;
		const run = isTodayRun(key) ? TODAY_RUNS[key] : undefined;
		if (run === undefined) return;
		await interaction.deferUpdate();
		await runFromButton(interaction, context.client, run);
		markEconomyActive(guild.id, user.id).catch((error: unknown) => {
			context.client.logger.debug({ err: toError(error) }, "[ECONOMY] Could not note a press for passive income.");
		});
		await interaction.editReply(await readToday(guild.id, user.id));
	},
});
