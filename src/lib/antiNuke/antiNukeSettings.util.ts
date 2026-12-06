import { type Guild, PermissionsBitField } from "discord.js";
import { UserFacingError } from "@core/errors";
import { listIncidents, type StoredIncident } from "@database/repositories/antiNukeIncidentRepository";
import {
	getAntiNukeSettings,
	saveAntiNukeSettings,
	type StoredAntiNuke,
} from "@database/repositories/antiNukeRepository";
import { watch } from "@lib/antiNuke/watchdog.util";
import { missingToPost } from "@lib/discord/channels.util";
import {
	type AntiNukeIncident,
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
	"BanMembers",
	"ManageChannels",
] as const;

export function normaliseAntiNuke(stored: StoredAntiNuke | null): AntiNukeSettings {
	return {
		enabled: stored?.enabled ?? DEFAULT_ANTI_NUKE.enabled,
		tier: isAntiNukeTier(stored?.tier) ? stored.tier : DEFAULT_ANTI_NUKE.tier,
		alertChannelId: stored?.alertChannelId ?? null,
		trustedUserIds: [...(stored?.trustedUserIds ?? [])],
		trustedRoleIds: [...(stored?.trustedRoleIds ?? [])],
		autoUndo: stored?.autoUndo ?? DEFAULT_ANTI_NUKE.autoUndo,
	};
}

export async function readAntiNuke(guildId: string): Promise<AntiNukeSettings> {
	return normaliseAntiNuke(await getAntiNukeSettings(guildId));
}

export function incidentView(stored: StoredIncident): AntiNukeIncident {
	const counts: AntiNukeIncident["counts"] = {};
	for (const item of stored.items) counts[item.type] = (counts[item.type] ?? 0) + 1;
	return {
		id: stored.id,
		executorId: stored.executorId,
		executorName: stored.executorName,
		detail: stored.detail,
		status: stored.status,
		at: new Date(stored.createdAt).toISOString(),
		counts,
		undoneByName: stored.undoneByName,
		result: stored.result,
	};
}

export function antiNukeOverviewOf(
	guild: Guild,
	settings: AntiNukeSettings,
	incidents: StoredIncident[] = [],
	now: number = Date.now(),
): AntiNukeOverview {
	const held = guild.members.me?.permissions ?? new PermissionsBitField();
	const alarm = watch.alarmUntil(guild.id, now);
	return {
		...settings,
		botMissing: held.missing(new PermissionsBitField([...WATCHDOG_NEEDS])),
		incidents: incidents.map(incidentView),
		alarmUntil: alarm === null ? null : new Date(alarm).toISOString(),
	};
}

export async function readAntiNukeOverview(guild: Guild): Promise<AntiNukeOverview> {
	const [settings, incidents] = await Promise.all([readAntiNuke(guild.id), listIncidents(guild.id)]);
	return antiNukeOverviewOf(guild, settings, incidents);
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
		autoUndo: patch.autoUndo ?? current.autoUndo,
	};
	await saveAntiNukeSettings(guild.id, next, updatedBy);
	return readAntiNukeOverview(guild);
}
