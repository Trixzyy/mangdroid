import { PermissionFlagsBits } from "discord.js";
import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import {
	ANTI_NUKE_PANEL_ID,
	antiNukePanel,
	applyAntiNukeSettings,
	healthPanel,
	readAntiNukeHealth,
	readAntiNukeOverview,
	standDown,
	TIER_NAMES,
} from "@lib/antiNuke";
import { redrawPanel } from "@lib/discord";
import { readStaffOverview, staffPanel } from "@lib/staff";
import { type AntiNukePatch, isAntiNukeTier } from "@testify/shared";

export default defineButton({
	id: ANTI_NUKE_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		const guild = interaction.guild;
		if (guild === null) return;

		// Trusting somebody lets them tear the server down unchecked, so only Administrator may change it.
		if (interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) !== true) {
			throw new UserFacingError("You need Administrator to change anti-nuke.");
		}
		const ownerId = interaction.user.id;

		if (interaction.isButton() && context.action === "back") {
			await redrawPanel(interaction, staffPanel(await readStaffOverview(guild), ownerId));
			return;
		}

		if (interaction.isButton() && context.action === "health") {
			await redrawPanel(interaction, healthPanel(await readAntiNukeHealth(context.client, guild), ownerId));
			return;
		}
		if (interaction.isButton() && context.action === "settings") {
			await redrawPanel(interaction, antiNukePanel(await readAntiNukeOverview(guild), ownerId));
			return;
		}

		if (interaction.isButton() && context.action === "calm") {
			const ended = await standDown(context.client, guild, interaction.user.username);
			await redrawPanel(
				interaction,
				antiNukePanel(await readAntiNukeOverview(guild), ownerId, {
					note: ended ? "The alarm is stood down." : "The alarm had already ended.",
				}),
			);
			return;
		}

		let patch: AntiNukePatch;
		let note: string;

		if (interaction.isButton() && context.action === "toggle") {
			const current = await readAntiNukeOverview(guild);
			patch = { enabled: !current.enabled };
			note = current.enabled ? "Anti-nuke is off. Nothing is watched." : "Anti-nuke is on.";
		} else if (interaction.isButton() && context.action === "autoundo") {
			const current = await readAntiNukeOverview(guild);
			patch = { autoUndo: !current.autoUndo };
			note = current.autoUndo
				? "Undo waits for somebody to press it."
				: "An attack that is contained is undone automatically after thirty seconds.";
		} else if (interaction.isStringSelectMenu() && context.action === "tier") {
			const tier = interaction.values[0];
			if (!isAntiNukeTier(tier)) return;
			patch = { tier };
			note = `Strictness is ${TIER_NAMES[tier]}.`;
		} else if (interaction.isChannelSelectMenu() && context.action === "channel") {
			const channelId = interaction.values[0] ?? null;
			patch = { alertChannelId: channelId };
			note = channelId === null ? "Alerts go to the owner only." : `Alerts are posted in <#${channelId}>.`;
		} else if (interaction.isMentionableSelectMenu() && context.action === "trusted") {
			patch = {
				trustedUserIds: [...interaction.users.filter((user) => !user.bot).keys()],
				trustedRoleIds: [...interaction.roles.keys()],
			};
			note = "The trusted list is saved.";
		} else {
			return;
		}

		const saved = await applyAntiNukeSettings(guild, patch, ownerId);
		await redrawPanel(interaction, antiNukePanel(saved, ownerId, { note }));
	},
});
