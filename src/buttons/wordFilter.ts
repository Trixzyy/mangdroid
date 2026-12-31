import { PermissionFlagsBits } from "discord.js";
import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { modalForm, pickedChannelId, redrawPanel } from "@lib/discord";
import { recordsSettings } from "@lib/settings";
import {
	applyWordFilterSettings,
	EVERY_LIST,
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
	handleAlikePatch,
	handledAlike,
	listSwitchPatch,
	rulesPatch,
	sharedRules,
	sharedRulesPatch,
	tierSettings,
	WORD_FILTER_LIMITS,
	WORD_TIERS,
	WORD_TIMEOUT_MINUTES,
	type WordFilterAction,
	type WordFilterPatch,
	type WordFilterRules,
	type WordFilterTier,
} from "@testify/shared";

const TOGGLES: Record<string, WordFilterAction> = { delete: "delete", warn: "warn", alert: "alert" };

function tierOf(value: string | undefined): WordFilterTier | null {
	return WORD_TIERS.find((tier) => tier === value) ?? null;
}

/** What a press on one of the rule rows changes, or null when it was not one. */
function ruleChange(action: string, rules: WordFilterRules): Partial<WordFilterRules> | null {
	const toggled = TOGGLES[action];
	if (toggled !== undefined) {
		return {
			actions: rules.actions.includes(toggled)
				? rules.actions.filter((held) => held !== toggled)
				: [...rules.actions, toggled],
		};
	}
	if (action === "timeout") return { timeoutMinutes: nextTimeout(rules.timeoutMinutes, WORD_TIMEOUT_MINUTES) };
	if (action === "names") return { names: !rules.names };
	return null;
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
				tab = "rules";
				note = current.checkEdits ? "Edited messages are no longer checked." : "Edited messages are checked too.";
			} else if (interaction.isButton() && context.action === "native") {
				patch = { nativeSync: !current.nativeSync };
				tab = "rules";
				note = current.nativeSync
					? "Discord's AutoMod no longer blocks slurs for the filter."
					: "Discord's AutoMod now blocks plain spellings of slurs before they are sent.";
			} else if (interaction.isModalSubmit() && context.action === "save-words") {
				const words = parseWordList(interaction.fields.getTextInputValue("words"));
				patch = { customWords: words, ...(words.length === 0 ? { custom: false } : {}) };
				note = `Saved ${String(Math.min(words.length, WORD_FILTER_LIMITS.maxCustomWords))} of your words.`;
			} else if (interaction.isModalSubmit() && context.action === "save-allow") {
				patch = { allowWords: parseWordList(interaction.fields.getTextInputValue("words")) };
				note = "Saved the allowed words.";
			} else if (interaction.isChannelSelectMenu() && context.action === "alert") {
				const channelId = interaction.values.length === 0 ? null : await pickedChannelId(interaction, guild);
				if (interaction.values.length > 0 && channelId === null) return;
				patch = { alertChannelId: channelId };
				tab = "rules";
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
			} else if (interaction.isButton() && context.action === "list" && tier !== null) {
				patch = listSwitchPatch(current, tier, !current[tier]);
				tab = "general";
				note = `${TIER_LABELS[tier]}: ${current[tier] ? "no longer caught" : "caught from now on"}.`;
			} else if (interaction.isButton() && context.action === "alike") {
				patch = handleAlikePatch(current);
				if (patch === null) {
					throw new UserFacingError("There are too many roles or channels to skip in one list. Take some out first.");
				}
				tab = "rules";
				note = "Everything the filter catches is now handled the same way.";
			} else if (interaction.isButton() && first === EVERY_LIST) {
				const change = ruleChange(context.action, sharedRules(current));
				if (change === null) return;
				tab = "rules";
				// Lists set apart since this panel was drawn keep their own rules, and the panel shows them.
				if (handledAlike(current)) patch = sharedRulesPatch(current, change);
				else note = "Nothing was changed: the lists have been set apart since, so each has its own rules now.";
			} else if (interaction.isButton() && tier !== null) {
				if (context.action === "toggle") {
					patch = { [tier]: !current[tier] };
					note = `The ${TIER_LABELS[tier].toLowerCase()} list is ${current[tier] ? "off" : "on"}.`;
				} else {
					const change = ruleChange(context.action, tierSettings(current, tier));
					if (change === null) return;
					patch = rulesPatch([tier], change);
				}
			} else {
				return;
			}

			const settings = patch === null ? current : await applyWordFilterSettings(guild, patch, ownerId);
			await redrawPanel(interaction, wordFilterPanel(settings, ownerId, tab, note));
		},
	}),
);
