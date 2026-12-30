import { LEVEL_LIMITS, type RoleSummary } from "@testify/shared";
import { type TFunction } from "i18next";
import { type GeneralSettings, TABS, type Tab } from "@/features/levelling/levelling.types";
import { oneOf } from "@/lib/oneOf";

export function tabFrom(raw: string | null): Tab {
	return oneOf(
		TABS.map((tab) => tab.key),
		raw,
		"general",
	);
}

export function roleNameOf(roles: { id: string; name: string }[], roleId: string, t: TFunction): string {
	return roles.find((role) => role.id === roleId)?.name ?? t("roleMenus.deletedRole");
}

/** The API refuses a whole write that names a role or channel deleted since. */
export function stillExists(id: string, existing: readonly { id: string }[]): boolean {
	return existing.some((entry) => entry.id === id);
}

/** The roles whose name holds what was typed, whatever its capitals; every role when nothing was. */
export function rolesNamed(roles: readonly RoleSummary[], search: string): RoleSummary[] {
	const wanted = search.trim().toLowerCase();
	return roles.filter((role) => role.name.toLowerCase().includes(wanted));
}

/** What is chosen with these added, up to the most a server may choose. */
export function withRoles(chosen: readonly string[], added: readonly { id: string }[]): string[] {
	return [...new Set([...chosen, ...added.map((role) => role.id)])].slice(0, LEVEL_LIMITS.maxCardRoles);
}

export function multiplierChoices(): number[] {
	const { minMultiplier, maxMultiplier } = LEVEL_LIMITS;
	return Array.from({ length: maxMultiplier - minMultiplier + 1 }, (_unused, index) => minMultiplier + index);
}

export function levellingSummary(
	settings: Pick<GeneralSettings, "enabled" | "announce" | "levelUpChannelId">,
	channel: string,
	t: TFunction,
): string {
	if (!settings.enabled) return t("levelling.summaryOff");
	if (!settings.announce) return t("levelling.summaryQuiet");
	return settings.levelUpChannelId === null
		? t("levelling.summaryWhereTalking")
		: t("levelling.summaryIn", { channel });
}
