import { MessageFlags } from "discord.js";
import { defineButton } from "@core/button";
import { checkOpenControl, refusalText } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { enteredCard, enterGiveaway, GIVEAWAY_COMMAND, GIVEAWAY_ID, leaveGiveaway, leftCard } from "@lib/giveaways";

const REFUSALS = {
	gone: "That giveaway has been deleted.",
	closed: "That giveaway has ended, so nobody else can enter or leave.",
} as const;

export default defineButton({
	id: GIVEAWAY_ID,

	async run(interaction, context) {
		const guild = interaction.guild;
		if (guild === null || !interaction.isButton()) return;

		const refused = await checkOpenControl(
			context.client,
			{ userId: interaction.user.id, guildId: guild.id, locale: interaction.locale },
			GIVEAWAY_COMMAND,
		);
		if (refused !== null) throw new UserFacingError(refusalText(refused));

		const [id = ""] = context.args;

		if (context.action === "leave") {
			const { outcome, reactionStays } = await leaveGiveaway(context.client, guild, id, interaction.user.id);
			if (outcome.kind === "gone" || outcome.kind === "closed") throw new UserFacingError(REFUSALS[outcome.kind]);
			await interaction.update(leftCard(outcome.giveaway, reactionStays));
			return;
		}
		if (context.action !== "enter" && context.action !== "rejoin") return;

		const outcome = await enterGiveaway(context.client, guild.id, id, interaction.user.id);
		if (outcome.kind === "gone" || outcome.kind === "closed") throw new UserFacingError(REFUSALS[outcome.kind]);

		const card = enteredCard(outcome.giveaway, outcome.kind === "already");
		// `rejoin` is on the private answer to leaving, so that answer is what changes.
		if (context.action === "rejoin") await interaction.update(card);
		else await interaction.reply({ ...card, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
	},
});
