import { type ButtonInteraction, MessageFlags, type ModalSubmitInteraction } from "discord.js";
import { defineButton } from "@core/button";
import { checkOpenControl, refusalText } from "@core/checks";
import { type TestifyClient } from "@core/client";
import { UserFacingError } from "@core/errors";
import { successEmbed } from "@lib/discord";
import { petHomeCard } from "@lib/economy";
import {
	collectPet,
	enteredCard,
	enterGiveaway,
	GIVEAWAY_COMMAND,
	GIVEAWAY_ID,
	leaveGiveaway,
	leftCard,
	notYetCard,
	petChoice,
	petChoiceCard,
	questionForm,
	wearPrize,
} from "@lib/giveaways";

const REFUSALS = {
	gone: "That giveaway has been deleted.",
	closed: "That giveaway has ended, so nobody else can enter or leave.",
	wrong: "That is not the answer. You can try again in half a minute.",
	wait: "You answered wrongly a moment ago. Wait half a minute, then press Enter to try again.",
	owned: "You already have what this one gives away, so there is nothing in it for you. Good luck in the next!",
} as const;

/** `back` is set on the private answer to leaving, so that answer is what changes. */
async function enter(
	interaction: ButtonInteraction | ModalSubmitInteraction,
	client: TestifyClient,
	id: string,
	back: boolean,
	answer?: string,
): Promise<void> {
	const guild = interaction.guild;
	if (guild === null) return;

	const outcome = await enterGiveaway(client, guild.id, id, interaction.user.id, {
		member: interaction.inCachedGuild() ? interaction.member : null,
		...(answer === undefined ? {} : { answer }),
	});
	if (!("giveaway" in outcome)) throw new UserFacingError(REFUSALS[outcome.kind]);
	if (outcome.kind === "ask") {
		if (interaction.isButton()) await interaction.showModal(questionForm(outcome.giveaway, outcome.question, back));
		return;
	}

	const card =
		outcome.kind === "short"
			? notYetCard(outcome.giveaway, outcome.progress)
			: enteredCard(outcome.giveaway, outcome.kind === "already", outcome.kind === "entered" ? outcome.held : null);
	if (back && (interaction.isButton() || interaction.isFromMessage())) await interaction.update(card);
	else await interaction.reply({ ...card, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
}

export default defineButton({
	id: GIVEAWAY_ID,

	async run(interaction, context) {
		const guild = interaction.guild;
		if (guild === null) return;

		const refused = await checkOpenControl(
			context.client,
			{ userId: interaction.user.id, guildId: guild.id, locale: interaction.locale },
			GIVEAWAY_COMMAND,
		);
		if (refused !== null) throw new UserFacingError(refusalText(refused));

		const [id = ""] = context.args;
		if (interaction.isModalSubmit()) {
			if (context.action !== "answer" && context.action !== "answer-back") return;
			const answer = interaction.fields.getTextInputValue("answer");
			await enter(interaction, context.client, id, context.action === "answer-back", answer);
			return;
		}
		if (!interaction.isButton()) return;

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
			await interaction.update(petHomeCard(won, "giveaway"));
			return;
		}
		if (context.action !== "enter" && context.action !== "rejoin") return;

		await enter(interaction, context.client, id, context.action === "rejoin");
	},
});
