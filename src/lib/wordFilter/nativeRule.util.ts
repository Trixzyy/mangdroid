import {
	AutoModerationActionType,
	type AutoModerationRule,
	AutoModerationRuleEventType,
	AutoModerationRuleTriggerType,
	DiscordAPIError,
	type Guild,
	PermissionFlagsBits,
} from "discord.js";
import { botName } from "@core/brand";
import { BUILT_IN_ALLOWED, EXTRA_SLURS } from "@lib/moderation/wordMatcher.util";
import { type WordFilterFields } from "@testify/shared";

/** Discord's caps on one keyword rule. */
export const NATIVE_LIMITS = { keywords: 1000, allowList: 100, roles: 20, channels: 50 } as const;

// A root that is never part of an innocent word may take a wildcard end; the rest are matched whole.
const WILDCARD_ROOTS = ["nigger", "nigga", "faggot", "tranny", "trannies", "chingchong", "africoon", "arabush"];
const WHOLE_WORDS = ["abo", "abos", "abeed", "chink", "chinks", "dyke", "dykes", "fag", "fags", "kike", "kikes"];

export type NativeOutcome = "made" | "updated" | "removed" | "unchanged" | "missingPermission" | "refused";

export function nativeRuleName(): string {
	return `${botName()} word filter`.slice(0, 100);
}

/** What the rule blocks, allows and leaves alone, built from the slur list and the server's own exemptions. */
export function nativeRuleShape(fields: WordFilterFields): {
	keywordFilter: string[];
	allowList: string[];
	exemptRoles: string[];
	exemptChannels: string[];
} {
	const unique = (values: readonly string[]): string[] => [...new Set(values)];
	return {
		keywordFilter: unique([...WILDCARD_ROOTS.map((root) => `${root}*`), ...WHOLE_WORDS, ...EXTRA_SLURS]).slice(
			0,
			NATIVE_LIMITS.keywords,
		),
		allowList: unique([...BUILT_IN_ALLOWED, ...fields.allowWords.map((word) => word.toLowerCase())]).slice(
			0,
			NATIVE_LIMITS.allowList,
		),
		exemptRoles: unique([...fields.exemptRoleIds, ...fields.slursExemptRoleIds]).slice(0, NATIVE_LIMITS.roles),
		exemptChannels: unique([...fields.exemptChannelIds, ...fields.slursExemptChannelIds]).slice(
			0,
			NATIVE_LIMITS.channels,
		),
	};
}

function oursIn(rules: Iterable<AutoModerationRule>, botId: string): AutoModerationRule | null {
	for (const rule of rules) {
		if (rule.creatorId === botId && rule.triggerType === AutoModerationRuleTriggerType.Keyword) {
			if (rule.name === nativeRuleName()) return rule;
		}
	}
	return null;
}

/** Makes, updates or removes the one AutoMod rule that copies the slur list, so it always matches the settings. */
export async function syncNativeRule(guild: Guild, fields: WordFilterFields): Promise<NativeOutcome> {
	const me = guild.members.me;
	const wanted = fields.nativeSync && fields.slurs;
	if (!me?.permissions.has(PermissionFlagsBits.ManageGuild)) return wanted ? "missingPermission" : "unchanged";

	try {
		const existing = oursIn((await guild.autoModerationRules.fetch()).values(), me.id);
		if (!wanted) {
			if (existing === null) return "unchanged";
			await existing.delete("The word filter's AutoMod copy was switched off.");
			return "removed";
		}

		const shape = nativeRuleShape(fields);
		const rule = {
			name: nativeRuleName(),
			eventType: AutoModerationRuleEventType.MessageSend,
			triggerMetadata: { keywordFilter: shape.keywordFilter, allowList: shape.allowList },
			actions: [
				{
					type: AutoModerationActionType.BlockMessage,
					metadata: { customMessage: "That message was blocked by the word filter." },
				},
			],
			enabled: true,
			exemptRoles: shape.exemptRoles,
			exemptChannels: shape.exemptChannels,
			reason: "Keeping the word filter's AutoMod copy in step with its settings.",
		};

		if (existing !== null) {
			await existing.edit(rule);
			return "updated";
		}
		await guild.autoModerationRules.create({ ...rule, triggerType: AutoModerationRuleTriggerType.Keyword });
		return "made";
	} catch (error) {
		if (error instanceof DiscordAPIError) return "refused";
		throw error;
	}
}
