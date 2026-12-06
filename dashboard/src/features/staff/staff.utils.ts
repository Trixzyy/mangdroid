import {
	type RoleSummary,
	STAFF_LEVELS,
	type StaffAction,
	type StaffLevel,
	type StaffOverview,
	type StaffPatch,
	type StaffSettings,
} from "@testify/shared";
import { type TFunction } from "i18next";
import { type TranslationKey } from "@/i18n";

export const LEVEL_LABELS: Readonly<Record<StaffLevel, TranslationKey>> = {
	helper: "staff.levelHelper",
	moderator: "staff.levelModerator",
	senior: "staff.levelSenior",
	admin: "staff.levelAdmin",
};

export const ACTION_LABELS: Readonly<Record<StaffAction, TranslationKey>> = {
	warn: "staff.actionWarn",
	timeout: "staff.actionTimeout",
	cases: "staff.actionCases",
	purge: "staff.actionPurge",
	nickname: "staff.actionNickname",
	kick: "staff.actionKick",
	lock: "staff.actionLock",
	slowmode: "staff.actionSlowmode",
	ban: "staff.actionBan",
	unban: "staff.actionUnban",
	softban: "staff.actionSoftban",
	roles: "staff.actionRoles",
};

export function hasRoles(levels: StaffSettings["levels"]): boolean {
	return STAFF_LEVELS.some((level) => levels[level].length > 0);
}

/** The levels after a change, as the server applies it: a role given one level leaves any other. */
export function withLevels(current: StaffSettings["levels"], changes: StaffPatch["levels"]): StaffSettings["levels"] {
	const next = { ...current };
	const moved = new Set<string>();
	for (const level of STAFF_LEVELS) {
		const given = changes?.[level];
		if (given === undefined) continue;
		next[level] = [...new Set(given)];
		for (const roleId of next[level]) moved.add(roleId);
	}
	for (const level of STAFF_LEVELS) {
		if (changes?.[level] === undefined) next[level] = next[level].filter((roleId) => !moved.has(roleId));
	}
	return next;
}

export function patched(current: StaffOverview, patch: StaffPatch): StaffOverview {
	const actions = { ...current.actions };
	for (const [action, level] of Object.entries(patch.actions ?? {})) {
		if (level !== undefined) actions[action as StaffAction] = level;
	}
	return {
		...current,
		enabled: patch.enabled ?? current.enabled,
		levels: withLevels(current.levels, patch.levels),
		actions,
	};
}

export function roleNames(roleIds: readonly string[], roles: readonly RoleSummary[], t: TFunction): string {
	return roleIds
		.map((roleId) => roles.find((role) => role.id === roleId)?.name ?? t("staff.deletedRole"))
		.join(t("common.listSeparator"));
}

export function staffSummary(staff: StaffSettings, t: TFunction): string {
	return staff.enabled ? t("staff.summaryOn") : t("staff.summaryOff");
}
