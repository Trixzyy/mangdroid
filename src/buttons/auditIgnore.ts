import { PermissionFlagsBits } from "discord.js";
import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { getAuditIgnored, setAuditIgnored } from "@database/repositories/auditLogRepository";
import { redrawPanel, stillThere } from "@lib/discord";
import {
	AUDIT_IGNORE_PANEL_ID,
	auditIgnorePanel,
	auditPanel,
	auditViewFor,
	ignoringSummary,
	readAuditLogOverview,
} from "@lib/moderation";
import { recordStaffChange } from "@lib/settings";

export default defineButton({
	id: AUDIT_IGNORE_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (!interaction.inCachedGuild() || !interaction.isMessageComponent()) return;
		const guild = interaction.guild;
		const userId = interaction.user.id;
		// Asked on every press: a channel left out of the log is what a demoted moderator would want.
		if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
			throw new UserFacingError("You need the Manage Server permission to choose what audit logging ignores.");
		}

		if (context.action === "back") {
			const view = await auditViewFor(context.client, interaction);
			await redrawPanel(interaction, auditPanel(await readAuditLogOverview(guild), view));
			return;
		}

		let saved = false;
		if (context.action === "channels" && interaction.isChannelSelectMenu()) {
			const before = await getAuditIgnored(guild.id);
			const after = await setAuditIgnored(guild.id, stillThere(guild, interaction.values));
			saved = after !== null;
			if (after !== null && (before?.length !== after.length || after.some((id) => !before.includes(id)))) {
				await recordStaffChange(guild, interaction.user, {
					action: "audit-log.ignored",
					summary: ignoringSummary(after.length),
				});
			}
		}

		const stored = await getAuditIgnored(guild.id);
		await redrawPanel(
			interaction,
			auditIgnorePanel(
				{ available: stored !== null, channelIds: stillThere(guild, stored ?? []), ...(saved ? { saved } : {}) },
				userId,
			),
		);
	},
});
