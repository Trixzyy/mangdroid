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
	requirementForm,
	requirementFrom,
	requirementRolesScreen,
	requirementsScreen,
	requireGiveaway,
	rerollGiveaway,
	startGiveawayNow,
	timeForm,
	unavailableKinds,
	winnersForm,
	wordsForm,
} from "@lib/giveaways";
import {
	type GiveawayRequirement,
	isRequirementKind,
	isRoleKind,
	isSwitchKind,
	type RoleKind,
	withoutRequirement,
	withRequirement,
} from "@testify/shared";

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

		const showNeeds = async (note?: string): Promise<void> =>
			redrawPanel(
				interaction,
				requirementsScreen(
					await requireGiveaway(guild.id, id),
					await unavailableKinds(client, guild.id),
					ownerId,
					note,
				),
			);
		const showRoles = async (kind: RoleKind): Promise<void> =>
			redrawPanel(interaction, requirementRolesScreen(await requireGiveaway(guild.id, id), kind, ownerId));
		/** Starts from what is stored now, so a requirement somebody else set since the panel was drawn is kept. */
		const saveNeeds = async (change: (now: readonly GiveawayRequirement[]) => GiveawayRequirement[]): Promise<void> => {
			const { requirements } = await requireGiveaway(guild.id, id);
			await changeGiveaway(client, guild, id, { requirements: change(requirements) }, giver);
		};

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

			case "needs":
				await showNeeds();
				return;

			case "need-pick": {
				const kind = interaction.isStringSelectMenu() ? (interaction.values[0] ?? "") : "";
				if (!interaction.isStringSelectMenu() || !isRequirementKind(kind)) return;
				if (isRoleKind(kind)) {
					await showRoles(kind);
					return;
				}
				if (isSwitchKind(kind)) {
					await saveNeeds((now) => withRequirement(now, { kind }));
					await showNeeds("Saved.");
					return;
				}
				await interaction.showModal(requirementForm(await requireGiveaway(guild.id, id), kind, ownerId));
				return;
			}

			case "need-save": {
				const next = requirementFrom(args[1] ?? "", (field) => typed(interaction, field));
				if (next === null) return;
				await saveNeeds((now) => withRequirement(now, next));
				await showNeeds("Saved.");
				return;
			}

			case "need-drop": {
				const kind = interaction.isStringSelectMenu() ? (interaction.values[0] ?? "") : "";
				if (!isRequirementKind(kind)) return;
				await saveNeeds((now) => withoutRequirement(now, kind));
				await showNeeds("Saved.");
				return;
			}

			case "need-roles": {
				const kind = args[1] ?? "";
				if (!interaction.isRoleSelectMenu() || !isRoleKind(kind)) return;
				const roleIds = interaction.values;
				await saveNeeds((now) => {
					if (roleIds.length === 0) return withoutRequirement(now, kind);
					const was = now.find((entry) => entry.kind === "roles");
					return withRequirement(now, kind === "roles" ? { kind, roleIds, all: was?.all ?? false } : { kind, roleIds });
				});
				await showRoles(kind);
				return;
			}

			case "need-one":
			case "need-every":
				await saveNeeds((now) =>
					now.map((entry) => (entry.kind === "roles" ? { ...entry, all: action === "need-every" } : entry)),
				);
				await showRoles("roles");
				return;

			case "needs-any":
			case "needs-all":
				await changeGiveaway(client, guild, id, { anyRequirement: action === "needs-any" }, giver);
				await showNeeds("Saved.");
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
