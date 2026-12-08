import { PermissionFlagsBits } from "discord.js";
import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { getAuditLogConfig } from "@database/repositories/auditLogRepository";
import { redrawPanel } from "@lib/discord";
import {
	applyAuditMedia,
	AUDIT_MEDIA_PANEL_ID,
	auditMediaPanel,
	auditPanel,
	auditSavedPanel,
	readAuditMedia,
} from "@lib/moderation";
import {
	AUDIT_MEDIA_CHANNEL_MODES,
	AUDIT_MEDIA_KINDS,
	AUDIT_MEDIA_LIMITS,
	type AuditMediaSettings,
} from "@testify/shared";

const offered = <T>(list: readonly T[], value: unknown): value is T => list.includes(value as T);

/** What one pick changes, or null when the pick is not one the panel offers. */
export function pickedChange(action: string, values: readonly string[]): Partial<AuditMediaSettings> | null {
	const [first] = values;
	switch (action) {
		case "kinds": {
			const kinds = values.filter((value) => offered(AUDIT_MEDIA_KINDS, value));
			return kinds.length === 0 ? null : { kinds };
		}
		case "size":
			return offered(AUDIT_MEDIA_LIMITS.maxMbChoices, Number(first)) ? { maxMb: Number(first) } : null;
		case "keep":
			return offered(AUDIT_MEDIA_LIMITS.keepMinutesChoices, Number(first)) ? { keepMinutes: Number(first) } : null;
		case "mode":
			return offered(AUDIT_MEDIA_CHANNEL_MODES, first) ? { channelMode: first } : null;
		case "channels":
			return { channelIds: values.slice(0, AUDIT_MEDIA_LIMITS.maxChannels) };
		default:
			return null;
	}
}

export default defineButton({
	id: AUDIT_MEDIA_PANEL_ID,
	ownerOnly: true,

	async run(interaction, context) {
		if (interaction.guild === null || !interaction.isMessageComponent()) return;
		const guild = interaction.guild;
		const userId = interaction.user.id;
		// Re-posting members' files where staff can read them is a Manage Server decision, asked on every press.
		if (interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) !== true) {
			throw new UserFacingError("You need the Manage Server permission to change media copies.");
		}

		if (context.action === "back") {
			const config = await getAuditLogConfig(guild.id);
			await redrawPanel(
				interaction,
				config === null
					? auditPanel({ channelId: null, enabled: [], dirty: false }, userId)
					: auditSavedPanel({ channelId: config.channelId, enabled: config.enabledLogs }, userId),
			);
			return;
		}

		// Re-read before every write, so two people with the panel open cannot undo each other.
		const current = await readAuditMedia(context.client, guild);
		let note: string | undefined;
		if (current.available && context.action !== "open") {
			const change =
				context.action === "toggle"
					? current.hostAllows || current.media.enabled
						? { enabled: !current.media.enabled }
						: null
					: interaction.isAnySelectMenu()
						? pickedChange(context.action, interaction.values)
						: null;
			if (change !== null) {
				await applyAuditMedia(context.client, guild.id, { ...current.media, ...change });
				note = context.action === "toggle" ? undefined : "Saved.";
			}
		}

		const fresh = await readAuditMedia(context.client, guild);
		const config = await getAuditLogConfig(guild.id);
		await redrawPanel(
			interaction,
			auditMediaPanel(
				{ ...fresh, logChannelId: config?.channelId ?? null, ...(note === undefined ? {} : { note }) },
				userId,
			),
		);
	},
});
