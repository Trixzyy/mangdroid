import { PermissionFlagsBits } from "discord.js";
import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { getTuning, saveTuning } from "@database/repositories/tuningRepository";
import { modalForm } from "@lib/discord";
import { TUNING_PANEL_ID, tuningPanel } from "@lib/economy";
import { formatMesos, formatNumber } from "@lib/format";
import { TUNING_LIMITS, TUNING_RATES, XP_COOLDOWN_SECONDS } from "@testify/shared";

const pick = <T extends number>(list: readonly T[], value: string | undefined): T | undefined =>
	list.find((choice) => String(choice) === value);

export default defineButton({
	id: TUNING_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		const guild = interaction.guild;
		if (guild === null) return;

		// Checked on the press and again on the form, since a role can change while the form is open.
		if (interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) !== true) {
			throw new UserFacingError("You need the Manage Server permission to change the economy and XP rates.");
		}

		const ownerId = interaction.user.id;
		const update = async (changes: Parameters<typeof saveTuning>[1], note: string): Promise<void> => {
			if (!interaction.isMessageComponent() && !(interaction.isModalSubmit() && interaction.isFromMessage())) return;
			const tuning = await saveTuning(guild.id, changes, ownerId);
			await interaction.update(tuningPanel(tuning, ownerId, note));
		};

		if (interaction.isStringSelectMenu()) {
			const value = interaction.values[0];
			if (context.action === "pay") {
				const payRate = pick(TUNING_RATES, value);
				if (payRate !== undefined) await update({ payRate }, `Pay is now ${String(payRate)}% of the usual.`);
			} else if (context.action === "pace") {
				const paceRate = pick(TUNING_RATES, value);
				if (paceRate !== undefined) await update({ paceRate }, `Cooldowns now last ${String(paceRate)}% of the usual.`);
			} else if (context.action === "passive") {
				const passiveRate = pick(TUNING_RATES, value);
				if (passiveRate !== undefined) {
					await update({ passiveRate }, `Passive income is now ${String(passiveRate)}% of the usual.`);
				}
			} else if (context.action === "gather") {
				const gatherRate = pick(TUNING_RATES, value);
				if (gatherRate !== undefined) {
					await update({ gatherRate }, `Gathering now pays ${String(gatherRate)}% of the usual.`);
				}
			} else if (context.action === "pets") {
				const petStrength = pick(TUNING_RATES, value);
				if (petStrength !== undefined) {
					await update({ petStrength }, `Pets now work at ${String(petStrength)}% of their usual strength.`);
				}
			} else if (context.action === "quests") {
				const questRate = pick(TUNING_RATES, value);
				if (questRate !== undefined) {
					await update({ questRate }, `Quests and achievements now pay ${String(questRate)}% of the usual.`);
				}
			} else if (context.action === "xp") {
				const xpRate = pick(TUNING_RATES, value);
				if (xpRate !== undefined) await update({ xpRate }, `XP is now ${String(xpRate)}% of the usual.`);
			} else if (context.action === "cooldown") {
				const xpCooldownSeconds = pick(XP_COOLDOWN_SECONDS, value);
				if (xpCooldownSeconds !== undefined) await update({ xpCooldownSeconds }, "The XP cooldown has changed.");
			}
			return;
		}

		if (context.action === "robbing" && interaction.isButton()) {
			const robbing = !(await getTuning(guild.id)).robbing;
			await update({ robbing }, robbing ? "Robbing is on." : "Robbing is off.");
			return;
		}

		if (context.action === "bounties" && interaction.isButton()) {
			const bounties = !(await getTuning(guild.id)).bounties;
			await update({ bounties }, bounties ? "Bounties are on." : "Bounties are off.");
			return;
		}

		const amounts = {
			wallet: {
				field: "startingWallet",
				title: "Starting wallet",
				hint: "",
				max: TUNING_LIMITS.maxStartingWallet,
				saved: (amount: number) => `New accounts start with ${formatMesos(amount)}.`,
			},
			send: {
				field: "newAccountSend",
				title: "New accounts can send a day",
				hint: " (0 is no limit)",
				max: TUNING_LIMITS.maxNewAccountSend,
				saved: (amount: number) =>
					amount === 0
						? "New accounts can send as much as they like."
						: `New accounts can send ${formatMesos(amount)} a day in their first week.`,
			},
		} as const;

		for (const [action, setting] of Object.entries(amounts)) {
			if (context.action === action && interaction.isButton()) {
				const current = await getTuning(guild.id);
				await interaction.showModal(
					modalForm({
						id: TUNING_PANEL_ID,
						action: `${action}-save`,
						args: [ownerId],
						title: setting.title,
						fields: [
							{
								id: "amount",
								label: `Between 0 and ${formatNumber(setting.max)}${setting.hint}`,
								value: String(current[setting.field]),
								maxLength: formatNumber(setting.max).length,
							},
						],
					}),
				);
				return;
			}

			if (context.action === `${action}-save` && interaction.isModalSubmit()) {
				const typed = interaction.fields.getTextInputValue("amount").replace(/[,\s]/g, "");
				const amount = Number(typed);
				if (typed === "" || !Number.isInteger(amount) || amount < 0 || amount > setting.max) {
					throw new UserFacingError(`Give a whole number between 0 and ${formatNumber(setting.max)}.`);
				}
				await update({ [setting.field]: amount }, setting.saved(amount));
				return;
			}
		}
	},
});
