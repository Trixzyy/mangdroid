import { PermissionFlagsBits } from "discord.js";
import { MINUTE_MS } from "@config/constants";
import { type ComponentInteraction, defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { pickedChannelId, redrawPanel } from "@lib/discord";
import {
	changeGiveaway,
	type Confirming,
	deletedPanel,
	deleteGiveaway,
	endFrom,
	endGiveaway,
	extendGiveaway,
	GIVEAWAY_EDIT_ID,
	giveawayPanel,
	lengthFrom,
	requireGiveaway,
	rerollGiveaway,
	startGiveawayNow,
	timeForm,
	winnersForm,
	wordsForm,
} from "@lib/giveaways";

function typed(interaction: ComponentInteraction, field: string): string {
	if (!interaction.isModalSubmit()) throw new UserFacingError("Open the form again and fill it in.");
	return interaction.fields.getTextInputValue(field).trim();
}

const FORMS = { words: wordsForm, winners: winnersForm, time: timeForm } as const;

const isForm = (action: string): action is keyof typeof FORMS => Object.hasOwn(FORMS, action);

export default defineButton({
	id: GIVEAWAY_EDIT_ID,
	ownerOnly: true,

	async run(interaction, { client, action, args }) {
		const guild = interaction.guild;
		if (guild === null) return;

		if (interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) !== true) {
			throw new UserFacingError("You need the Manage Server permission to change giveaways.");
		}

		const ownerId = interaction.user.id;
		const giver = { mayGive: interaction.memberPermissions.has(PermissionFlagsBits.Administrator) };
		const [id = ""] = args;
		const show = async (note?: string, confirming?: Confirming): Promise<void> =>
			redrawPanel(
				interaction,
				await giveawayPanel(client, await requireGiveaway(guild.id, id), ownerId, { note, confirming }),
			);

		if (isForm(action)) {
			if (interaction.isButton()) {
				await interaction.showModal(FORMS[action](await requireGiveaway(guild.id, id), ownerId));
			}
			return;
		}

		switch (action) {
			case "open":
				await show();
				return;

			case "save-words":
				await changeGiveaway(
					client,
					guild,
					id,
					{
						prize: typed(interaction, "prize"),
						description: typed(interaction, "description"),
					},
					giver,
				);
				await show("Saved.");
				return;

			case "save-winners":
				await changeGiveaway(
					client,
					guild,
					id,
					{ winnerCount: Number(typed(interaction, "winners") || Number.NaN) },
					giver,
				);
				await show("Saved.");
				return;

			case "save-end": {
				const { endAt } = await requireGiveaway(guild.id, id);
				await changeGiveaway(
					client,
					guild,
					id,
					{ endAt: endFrom(typed(interaction, "end"), endAt ?? new Date()) },
					giver,
				);
				await show("Moved.");
				return;
			}

			case "save-start": {
				const start = typed(interaction, "start");
				const length = typed(interaction, "length");
				await changeGiveaway(
					client,
					guild,
					id,
					{
						...(start === "" ? {} : { startAt: new Date(Date.now() + lengthFrom(start)) }),
						...(length === "" ? {} : { durationMs: lengthFrom(length) }),
					},
					giver,
				);
				await show("Saved.");
				return;
			}

			case "shift":
				await extendGiveaway(client, guild, id, Number(args[1]) * MINUTE_MS);
				await show("Moved.");
				return;

			case "channel": {
				const channelId = await pickedChannelId(interaction, guild);
				if (channelId === null) return;
				await changeGiveaway(client, guild, id, { channelId }, giver);
				await show("Saved.");
				return;
			}

			case "replace":
				if (!interaction.isStringSelectMenu()) return;
				await rerollGiveaway(client, guild, id, interaction.values[0] ?? "", giver);
				await show("Drew somebody new.");
				return;

			case "end":
			case "delete":
			case "reroll":
				await show(undefined, action);
				return;

			case "start":
				await startGiveawayNow(client, guild, id);
				await show("Started.");
				return;

			case "end-yes":
				await show((await endGiveaway(client, guild.id, id)) === null ? "It is being drawn right now." : "Drawn.");
				return;

			case "reroll-yes":
				await rerollGiveaway(client, guild, id, null, giver);
				await show("Drawn again.");
				return;

			case "delete-yes": {
				const { prize } = await requireGiveaway(guild.id, id);
				await deleteGiveaway(client, guild.id, id);
				await redrawPanel(interaction, deletedPanel(prize));
				return;
			}
		}
	},
});
