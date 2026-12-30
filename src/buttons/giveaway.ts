import { MessageFlags } from "discord.js";
import { defineButton } from "@core/button";
import { checkOpenControl, refusalText } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { successEmbed } from "@lib/discord";
import {
	collectPet,
	enteredCard,
	enterGiveaway,
	GIVEAWAY_COMMAND,
	GIVEAWAY_ID,
	leaveGiveaway,
	leftCard,
	petChoice,
	petChoiceCard,
	petHomeCard,
	wearPrize,
} from "@lib/giveaways";

const REFUSALS = {
	gone: "That giveaway has been deleted.",
	closed: "That giveaway has ended, so nobody else can enter or leave.",
	owned: "You already have what this one gives away, so there is nothing in it for you. Good luck in the next!",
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
			if (!("giveaway" in outcome)) throw new UserFacingError(REFUSALS[outcome.kind]);
			await interaction.update(leftCard(outcome.giveaway, reactionStays));
			return;
		}
		if (context.action === "wear") {
			const name = await wearPrize(guild.id, id, interaction.user.id);
			await interaction.reply({
				embeds: [
					successEmbed(
						`You are now wearing **${name}**. It shows on your profile, stats, rank card and the leaderboard.\n` +
							"-# `/shop section:looks` has all of yours, to change or take off.",
					),
				],
				flags: MessageFlags.Ephemeral,
			});
			return;
		}
		if (context.action === "collect") {
			await interaction.reply({
				...petChoiceCard(await petChoice(guild.id, id, interaction.user.id)),
				flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
			});
			return;
		}
		if (context.action === "take") {
			const { won } = await collectPet(guild.id, id, interaction.user.id, context.args[1] ?? "");
			await interaction.update(petHomeCard(won));
			return;
		}
		if (context.action !== "enter" && context.action !== "rejoin") return;

		const outcome = await enterGiveaway(context.client, guild.id, id, interaction.user.id);
		if (!("giveaway" in outcome)) throw new UserFacingError(REFUSALS[outcome.kind]);

		const card = enteredCard(outcome.giveaway, outcome.kind === "already");
		// `rejoin` is on the private answer to leaving, so that answer is what changes.
		if (context.action === "rejoin") await interaction.update(card);
		else await interaction.reply({ ...card, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
	},
});
