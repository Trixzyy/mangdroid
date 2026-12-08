import {
	ANTI_NUKE_LIMITS,
	type AntiNukeIncident,
	type HealthCheck,
	type AntiNukeOverview,
	type AntiNukePatch,
	type AntiNukeTier,
	idFromQuery,
	INCIDENT_ITEM_TYPES,
	type IncidentItemType,
	type IncidentStatus,
	TIER_THRESHOLDS,
	type UndoPlan,
} from "@testify/shared";
import { type TFunction } from "i18next";
import { permissionLabel } from "@/features/commands/permissions.labels";
import { type TranslationKey } from "@/i18n";

export const TIER_LABELS: Readonly<Record<AntiNukeTier, TranslationKey>> = {
	relaxed: "antiNuke.tierRelaxed",
	balanced: "antiNuke.tierBalanced",
	strict: "antiNuke.tierStrict",
};

export function patched(current: AntiNukeOverview, patch: AntiNukePatch): AntiNukeOverview {
	return {
		...current,
		enabled: patch.enabled ?? current.enabled,
		tier: patch.tier ?? current.tier,
		alertChannelId: patch.alertChannelId === undefined ? current.alertChannelId : patch.alertChannelId,
		trustedUserIds: patch.trustedUserIds ?? current.trustedUserIds,
		trustedRoleIds: patch.trustedRoleIds ?? current.trustedRoleIds,
		autoUndo: patch.autoUndo ?? current.autoUndo,
	};
}

/** What a tier does, in the reader's words. */
export function tierDescription(tier: AntiNukeTier, t: TFunction): string {
	const each = TIER_THRESHOLDS[tier];
	return [
		t("antiNuke.tierCounts", {
			minutes: ANTI_NUKE_LIMITS.windowMinutes,
			removals: each.removals,
			deletes: each.deletes,
			webhooks: each.webhooks,
		}),
		each.containInstant ? t("antiNuke.instantContained") : t("antiNuke.instantReported"),
		...(each.timeOut ? [t("antiNuke.timesOut")] : []),
		...(each.alarmPoints === null ? [] : [t("antiNuke.alarmTier")]),
	].join(" ");
}

export function antiNukeSummary(settings: AntiNukeOverview, t: TFunction): string {
	if (!settings.enabled) return t("antiNuke.summaryOff");
	return t("antiNuke.summaryOn", { tier: t(TIER_LABELS[settings.tier]) });
}

/** A typed ID or mention, unless it is already trusted. */
export function trustedIdFrom(text: string, current: readonly string[]): string | null {
	const id = idFromQuery(text.trim());
	return id === null || current.includes(id) ? null : id;
}

const ITEM_LABELS: Readonly<Record<IncidentItemType, TranslationKey>> = {
	ban: "antiNuke.itemBan",
	kick: "antiNuke.itemKick",
	channel: "antiNuke.itemChannel",
	role: "antiNuke.itemRole",
	webhook: "antiNuke.itemWebhook",
	prune: "antiNuke.itemPrune",
	bot: "antiNuke.itemBot",
	grant: "antiNuke.itemGrant",
};

const STATUS_LABELS: Readonly<Record<Exclude<IncidentStatus, "undone">, TranslationKey>> = {
	containing: "antiNuke.statusContaining",
	contained: "antiNuke.statusContained",
	reported: "antiNuke.statusReported",
	undoing: "antiNuke.statusUndoing",
	interrupted: "antiNuke.statusInterrupted",
};

const UNDOABLE: readonly IncidentStatus[] = ["contained", "reported", "interrupted"];

export const undoable = (incident: Pick<AntiNukeIncident, "status">): boolean => UNDOABLE.includes(incident.status);

export function incidentStatus(incident: Pick<AntiNukeIncident, "status" | "undoneByName">, t: TFunction): string {
	if (incident.status === "undone") return t("antiNuke.statusUndone", { name: incident.undoneByName ?? "" });
	return t(STATUS_LABELS[incident.status]);
}

/** What the attacker did, counted by kind in a fixed order. */
export function incidentCounts(incident: Pick<AntiNukeIncident, "counts">, t: TFunction): string[] {
	return INCIDENT_ITEM_TYPES.flatMap((type) => {
		const value = incident.counts[type] ?? 0;
		return value === 0 ? [] : [t("antiNuke.itemCount", { label: t(ITEM_LABELS[type]), value })];
	});
}

export function planItems(plan: UndoPlan, t: TFunction): string[] {
	const separator = t("common.listSeparator");
	return [
		...(plan.unban > 0 ? [t("antiNuke.planUnban", { value: plan.unban })] : []),
		...(plan.roles.length > 0 ? [t("antiNuke.planRoles", { names: plan.roles.join(separator) })] : []),
		...(plan.channels.length > 0 ? [t("antiNuke.planChannels", { names: plan.channels.join(separator) })] : []),
		...(plan.webhooks > 0 ? [t("antiNuke.planWebhooks", { value: plan.webhooks })] : []),
	];
}

export function lostItems(plan: UndoPlan, t: TFunction): string[] {
	return [
		...(plan.channels.length > 0 ? [t("antiNuke.lostMessages")] : []),
		...(plan.kicks > 0 ? [t("antiNuke.lostKicks", { value: plan.kicks })] : []),
		...(plan.pruned ? [t("antiNuke.lostPruned")] : []),
		...(plan.roles.length + plan.channels.length > 0 ? [t("antiNuke.lostIds")] : []),
	];
}

/** One health check in the reader's words; `roleName` names a role id, or says it is unknown. */
export function healthText(check: HealthCheck, t: TFunction, roleName: (id: string) => string): string {
	const separator = t("common.listSeparator");
	const roles = check.roleIds.map(roleName).join(separator);
	const permissions = check.permissions.map((flag) => permissionLabel(flag, t)).join(separator);
	switch (check.key) {
		case "botRole":
			return check.level === "ok" ? t("antiNuke.healthBotRoleOk") : t("antiNuke.healthBotRoleBad", { roles });
		case "botPermissions":
			return check.level === "ok"
				? t("antiNuke.healthBotPermissionsOk")
				: t("antiNuke.healthBotPermissionsBad", { permissions });
		case "watchdog":
			return check.level === "ok" ? t("antiNuke.healthWatchdogOk") : t("antiNuke.healthWatchdogOff");
		case "alerts":
			return check.level === "ok" ? t("antiNuke.healthAlertsOk") : t("antiNuke.healthAlertsOwnerOnly");
		case "everyone":
			return check.level === "ok" ? t("antiNuke.healthEveryoneOk") : t("antiNuke.healthEveryoneBad", { permissions });
		case "staff":
			return check.level === "ok" ? t("antiNuke.healthStaffOn") : t("antiNuke.healthStaffOff");
		case "powerfulRoles":
			if (check.level === "warn") return t("antiNuke.healthStaffRolesHold", { roles });
			return check.roleIds.length === 0 ? t("antiNuke.healthPowerfulNone") : t("antiNuke.healthPowerful", { roles });
		case "commandsHidden":
			if (check.level === "info") return t("antiNuke.healthCommandsUnread");
			if (check.level === "ok") return t("antiNuke.healthCommandsOk");
			return t("antiNuke.healthCommandsHidden", {
				list: check.hidden
					.map((each) =>
						t("antiNuke.healthCommandsRole", {
							role: roleName(each.roleId),
							commands: each.commands.map((name) => `/${name}`).join(separator),
						}),
					)
					.join(separator),
			});
	}
}
