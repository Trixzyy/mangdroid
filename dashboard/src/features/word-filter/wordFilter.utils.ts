import { type WordFilterAction, type WordFilterSettings, type WordFilterTier } from "@testify/shared";
import { type TFunction } from "i18next";
import { type TranslationKey } from "@/i18n";
import { formatUnit } from "@/lib/intl";

export const TIER_NAMES: Record<WordFilterTier, TranslationKey> = {
	slurs: "wordFilter.tierSlurs",
	custom: "wordFilter.tierCustom",
	profanity: "wordFilter.tierProfanity",
};

export const TIER_BODIES: Record<WordFilterTier, TranslationKey> = {
	slurs: "wordFilter.slursBody",
	custom: "wordFilter.customBody",
	profanity: "wordFilter.profanityBody",
};

/** The order the lists are offered in; what a message is judged by first is `WORD_TIERS`. */
export const LIST_ORDER: readonly WordFilterTier[] = ["slurs", "profanity", "custom"];

export interface RuleLabels {
	actions: TranslationKey;
	timeout: TranslationKey;
	names: TranslationKey;
}

/** The rules' labels while one set covers the whole filter. */
export const SHARED_LABELS: RuleLabels = {
	actions: "wordFilter.sharedActions",
	timeout: "wordFilter.sharedTimeout",
	names: "wordFilter.sharedNames",
};

interface TierLabels extends RuleLabels {
	on: TranslationKey;
	roles: TranslationKey;
	channels: TranslationKey;
}

export const TIER_LABELS: Record<WordFilterTier, TierLabels> = {
	slurs: {
		on: "wordFilter.slurs",
		actions: "wordFilter.slursActions",
		timeout: "wordFilter.slursTimeout",
		names: "wordFilter.slursNames",
		roles: "wordFilter.slursExemptRoleIds",
		channels: "wordFilter.slursExemptChannelIds",
	},
	custom: {
		on: "wordFilter.custom",
		actions: "wordFilter.customActions",
		timeout: "wordFilter.customTimeout",
		names: "wordFilter.customNames",
		roles: "wordFilter.customExemptRoleIds",
		channels: "wordFilter.customExemptChannelIds",
	},
	profanity: {
		on: "wordFilter.profanity",
		actions: "wordFilter.profanityActions",
		timeout: "wordFilter.profanityTimeout",
		names: "wordFilter.profanityNames",
		roles: "wordFilter.profanityExemptRoleIds",
		channels: "wordFilter.profanityExemptChannelIds",
	},
};

export const ACTION_NAMES: Record<WordFilterAction, TranslationKey> = {
	delete: "wordFilter.actionDelete",
	warn: "wordFilter.actionWarn",
	alert: "wordFilter.actionAlert",
};

/** Splits what was typed into words the way the Discord form does: by line or by comma, blanks dropped. */
export function parseWords(text: string): string[] {
	return text
		.split(/[\n,]/)
		.map((word) => word.trim())
		.filter((word) => word.length > 0);
}

export function timeoutText(minutes: number): string {
	if (minutes % 10080 === 0) return formatUnit(minutes / 10080, "week", { display: "long" });
	if (minutes % 1440 === 0) return formatUnit(minutes / 1440, "day", { display: "long" });
	if (minutes % 60 === 0) return formatUnit(minutes / 60, "hour", { display: "long" });
	return formatUnit(minutes, "minute", { display: "long" });
}

export function wordFilterSummary(settings: WordFilterSettings, t: TFunction): string {
	const on = LIST_ORDER.filter((tier) => settings[tier]);
	if (on.length === 0) return t("wordFilter.summaryOff");
	return t("wordFilter.summaryOn", { lists: on.map((tier) => t(TIER_NAMES[tier])).join(t("common.listSeparator")) });
}
