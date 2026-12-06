import { type Guild, PermissionsBitField } from "discord.js";
import { UserFacingError } from "@core/errors";
import {
	getAntiNukeSettings,
	saveAntiNukeSettings,
	type StoredAntiNuke,
} from "@database/repositories/antiNukeRepository";
import { missingToPost } from "@lib/discord/channels.util";
import {
	type AntiNukeOverview,
	type AntiNukePatch,
	type AntiNukeSettings,
	DEFAULT_ANTI_NUKE,
	isAntiNukeTier,
} from "@testify/shared";

/** What the watchdog needs: the audit log to see, and the rest to contain. */
export const WATCHDOG_NEEDS = [
	"ViewAuditLog",
	"ManageRoles",
	"ManageWebhooks",
	"KickMembers",
	"ModerateMembers",
] as const;

export function normaliseAntiNuke(stored: StoredAntiNuke | null): AntiNukeSettings {
	return {
		enabled: stored?.enabled ?? DEFAULT_ANTI_NUKE.enabled,
		tier: isAntiNukeTier(stored?.tier) ? stored.tier : DEFAULT_ANTI_NUKE.tier,
		alertChannelId: stored?.alertChannelId ?? null,
		trustedUserIds: [...(stored?.trustedUserIds ?? [])],
		trustedRoleIds: [...(stored?.trustedRoleIds ?? [])],
	};
}

export async function readAntiNuke(guildId: string): Promise<AntiNukeSettings> {
	return normaliseAntiNuke(await getAntiNukeSettings(guildId));
}

export function antiNukeOverviewOf(guild: Guild, settings: AntiNukeSettings): AntiNukeOverview {
	const held = guild.members.me?.permissions ?? new PermissionsBitField();
	return { ...settings, botMissing: held.missing(new PermissionsBitField([...WATCHDOG_NEEDS])) };
}

export async function readAntiNukeOverview(guild: Guild): Promise<AntiNukeOverview> {
	return antiNukeOverviewOf(guild, await readAntiNuke(guild.id));
}

export async function applyAntiNukeSettings(
	guild: Guild,
	patch: AntiNukePatch,
	updatedBy: string | null,
): Promise<AntiNukeOverview> {
	const current = await readAntiNuke(guild.id);

	if (patch.alertChannelId) {
		const channel = guild.channels.cache.get(patch.alertChannelId);
		if (!channel?.isTextBased()) throw new UserFacingError("Pick a text channel in this server for alerts.");
		const missing = missingToPost(channel, ["EmbedLinks"]);
		if (missing.length > 0) {
			throw new UserFacingError(`I need ${missing.join(", ")} in <#${channel.id}> to post alerts there.`);
		}
	}
	for (const roleId of patch.trustedRoleIds ?? []) {
		if (!guild.roles.cache.has(roleId)) throw new UserFacingError("One of those roles is not in this server.");
		if (roleId === guild.id) throw new UserFacingError("Trusting @everyone would trust everybody.");
	}

	const next: AntiNukeSettings = {
		enabled: patch.enabled ?? current.enabled,
		tier: patch.tier ?? current.tier,
		alertChannelId: patch.alertChannelId === undefined ? current.alertChannelId : patch.alertChannelId,
		trustedUserIds: [...new Set(patch.trustedUserIds ?? current.trustedUserIds)],
		trustedRoleIds: [...new Set(patch.trustedRoleIds ?? current.trustedRoleIds)],
	};
	await saveAntiNukeSettings(guild.id, next, updatedBy);
	return readAntiNukeOverview(guild);
}
