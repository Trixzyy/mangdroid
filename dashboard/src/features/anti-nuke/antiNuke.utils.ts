import {
	ANTI_NUKE_LIMITS,
	type AntiNukeOverview,
	type AntiNukePatch,
	type AntiNukeTier,
	idFromQuery,
	TIER_THRESHOLDS,
} from "@testify/shared";
import { type TFunction } from "i18next";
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
