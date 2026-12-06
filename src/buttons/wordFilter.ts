import { PermissionFlagsBits } from "discord.js";
import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { modalForm, pickedChannelId, redrawPanel } from "@lib/discord";
import { recordsSettings } from "@lib/settings";
import {
	applyWordFilterSettings,
	isWordFilterTab,
	nextTimeout,
	parseWordList,
	readWordFilterSettings,
	TIER_LABELS,
	WORD_FILTER_PANEL_ID,
	type WordFilterTab,
	wordFilterPanel,
} from "@lib/wordFilter";
import {
	tierSettings,
	WORD_FILTER_LIMITS,
	WORD_TIERS,
	WORD_TIMEOUT_MINUTES,
	type WordFilterAction,
	type WordFilterPatch,
	type WordFilterTier,
} from "@testify/shared";

const TOGGLES: Record<string, WordFilterAction> = { delete: "delete", warn: "warn", alert: "alert" };

function tierOf(value: string | undefined): WordFilterTier | null {
	return WORD_TIERS.find((tier) => tier === value) ?? null;
}

export default recordsSettings(
	["word-filter.update"],
	defineButton({
		id: WORD_FILTER_PANEL_ID,
		ownerOnly: true,

		async run(interaction, context) {
			const guild = interaction.guild;
			if (guild === null) return;

			// The filter can time members out, so arranging that asks what `/mute` asks.
			const permissions = interaction.memberPermissions;
			if (
				permissions?.has(PermissionFlagsBits.ManageGuild) !== true ||
				!permissions.has(PermissionFlagsBits.ModerateMembers)
			) {
				throw new UserFacingError("You need Manage Server and Moderate Members to change the word filter.");
			}

			const ownerId = interaction.user.id;
			const [first] = context.args;
			const tier = tierOf(first);
			const current = await readWordFilterSettings(guild);

			if (interaction.isButton() && (context.action === "words" || context.action === "allow")) {
				const custom = context.action === "words";
				await interaction.showModal(
					modalForm({
						id: WORD_FILTER_PANEL_ID,
						action: custom ? "save-words" : "save-allow",
						args: [ownerId],
						title: custom ? "Your words" : "Allowed words",
						fields: [
							{
								id: "words",
								label: "One per line, or separated by commas",
								value: (custom ? current.customWords : current.allowWords).join("\n"),
								paragraph: true,
								required: false,
								maxLength: 4_000,
							},
						],
					}),
				);
				return;
			}

			let tab: WordFilterTab = tier ?? "general";
			let patch: WordFilterPatch | null = null;
			let note: string | undefined;

			if (interaction.isButton() && context.action === "tab") {
				tab = isWordFilterTab(first) ? first : "general";
			} else if (interaction.isButton() && context.action === "edits") {
				patch = { checkEdits: !current.checkEdits };
				note = current.checkEdits ? "Edited messages are no longer checked." : "Edited messages are checked too.";
			} else if (interaction.isButton() && context.action === "native") {
				patch = { nativeSync: !current.nativeSync };
				note = current.nativeSync
					? "Discord's AutoMod no longer blocks slurs for the filter."
					: "Discord's AutoMod now blocks plain spellings of slurs before they are sent.";
			} else if (interaction.isModalSubmit() && context.action === "save-words") {
				const words = parseWordList(interaction.fields.getTextInputValue("words"));
				patch = { customWords: words, ...(words.length === 0 ? { custom: false } : {}) };
				tab = "custom";
				note = `Saved ${String(Math.min(words.length, WORD_FILTER_LIMITS.maxCustomWords))} of your words.`;
			} else if (interaction.isModalSubmit() && context.action === "save-allow") {
				patch = { allowWords: parseWordList(interaction.fields.getTextInputValue("words")) };
				note = "Saved the allowed words.";
			} else if (interaction.isChannelSelectMenu() && context.action === "alert") {
				const channelId = interaction.values.length === 0 ? null : await pickedChannelId(interaction, guild);
				if (interaction.values.length > 0 && channelId === null) return;
				patch = { alertChannelId: channelId };
				note = channelId === null ? "Alerts are off." : `Alerts go to <#${channelId}>.`;
			} else if (interaction.isRoleSelectMenu() && context.action === "roles") {
				patch =
					tier === null ? { exemptRoleIds: interaction.values } : { [`${tier}ExemptRoleIds`]: interaction.values };
				note = "Saved the roles left alone.";
			} else if (interaction.isChannelSelectMenu() && context.action === "channels") {
				patch =
					tier === null
						? { exemptChannelIds: interaction.values }
						: { [`${tier}ExemptChannelIds`]: interaction.values };
				note = "Saved the channels left alone.";
			} else if (interaction.isButton() && tier !== null) {
				const settings = tierSettings(current, tier);
				const toggled = TOGGLES[context.action];
				if (toggled !== undefined) {
					const actions = settings.actions.includes(toggled)
						? settings.actions.filter((action) => action !== toggled)
						: [...settings.actions, toggled];
					patch = { [`${tier}Actions`]: actions };
				} else if (context.action === "timeout") {
					patch = { [`${tier}Timeout`]: nextTimeout(settings.timeoutMinutes, WORD_TIMEOUT_MINUTES) };
				} else if (context.action === "names") {
					patch = { [`${tier}Names`]: !settings.names };
				} else if (context.action === "toggle") {
					patch = { [tier]: !settings.enabled };
					note = `The ${TIER_LABELS[tier].toLowerCase()} list is ${settings.enabled ? "off" : "on"}.`;
				} else {
					return;
				}
			} else {
				return;
			}

			const settings = patch === null ? current : await applyWordFilterSettings(guild, patch, ownerId);
			await redrawPanel(interaction, wordFilterPanel(settings, ownerId, tab, note));
		},
	}),
);
