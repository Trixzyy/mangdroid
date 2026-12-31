import { z } from "zod";
import { snowflake } from "./schemas";
import { plainLine } from "./text";

/** The word filter's lists, worst first: a message holding words from two is judged by the first. */
export const WORD_TIERS = ["slurs", "custom", "profanity"] as const;
export type WordFilterTier = (typeof WORD_TIERS)[number];

/** What a tier does to a message; a timeout is chosen apart, by its length. */
export const WORD_ACTIONS = ["delete", "warn", "alert"] as const;
export type WordFilterAction = (typeof WORD_ACTIONS)[number];

/** Timeout lengths a tier may use, in minutes. */
export const WORD_TIMEOUT_MINUTES = [5, 10, 30, 60, 360, 1_440, 10_080] as const;
export type WordTimeout = (typeof WORD_TIMEOUT_MINUTES)[number];

export const WORD_FILTER_LIMITS = {
	maxCustomWords: 200,
	maxAllowWords: 100,
	minWordLength: 2,
	maxWordLength: 40,
	maxExemptRoles: 25,
	maxExemptChannels: 25,
	/** A member is warned at most once a minute per tier, so a burst of messages is one warning, not ten. */
	warnEverySeconds: 60,
} as const;

/** The bot permissions a tier's actions need, by Discord's flag name. */
export const WORD_FILTER_NEEDS = ["ManageMessages", "ModerateMembers", "ManageNicknames", "ManageGuild"] as const;
export type WordFilterNeed = (typeof WORD_FILTER_NEEDS)[number];

/** One tier as the bot reads it; stored and sent flat, `slursActions` and so on, so a backup can carry it. */
export interface WordFilterTierSettings {
	enabled: boolean;
	actions: WordFilterAction[];
	timeoutMinutes: WordTimeout | null;
	/** Whether nicknames, display names and usernames are checked against this tier too. */
	names: boolean;
	exemptRoleIds: string[];
	exemptChannelIds: string[];
}

/** Every stored setting, flat. */
export interface WordFilterFields {
	slurs: boolean;
	slursActions: WordFilterAction[];
	slursTimeout: WordTimeout | null;
	slursNames: boolean;
	slursExemptRoleIds: string[];
	slursExemptChannelIds: string[];
	custom: boolean;
	customActions: WordFilterAction[];
	customTimeout: WordTimeout | null;
	customNames: boolean;
	customExemptRoleIds: string[];
	customExemptChannelIds: string[];
	profanity: boolean;
	profanityActions: WordFilterAction[];
	profanityTimeout: WordTimeout | null;
	profanityNames: boolean;
	profanityExemptRoleIds: string[];
	profanityExemptChannelIds: string[];
	customWords: string[];
	allowWords: string[];
	/** Exempt from every tier. */
	exemptRoleIds: string[];
	exemptChannelIds: string[];
	alertChannelId: string | null;
	checkEdits: boolean;
	/** Whether the slur tier is also kept as one of Discord's own AutoMod keyword rules. */
	nativeSync: boolean;
}

export interface WordFilterSettings extends WordFilterFields {
	/** Permissions the bot lacks that a switched-on tier's actions need. */
	botMissing: WordFilterNeed[];
	/** False when an alert channel is set and the bot cannot post in it. */
	alertCanSend: boolean;
}

/** A server that never opened the panel: slurs deleted and warned, everything else off. */
export const WORD_FILTER_DEFAULTS: WordFilterFields = {
	slurs: true,
	slursActions: ["delete", "warn", "alert"],
	slursTimeout: null,
	slursNames: true,
	slursExemptRoleIds: [],
	slursExemptChannelIds: [],
	custom: false,
	customActions: ["delete", "alert"],
	customTimeout: null,
	customNames: false,
	customExemptRoleIds: [],
	customExemptChannelIds: [],
	profanity: false,
	profanityActions: ["delete"],
	profanityTimeout: null,
	profanityNames: false,
	profanityExemptRoleIds: [],
	profanityExemptChannelIds: [],
	customWords: [],
	allowWords: [],
	exemptRoleIds: [],
	exemptChannelIds: [],
	alertChannelId: null,
	checkEdits: true,
	nativeSync: false,
};

/** One tier's settings out of the flat record. */
export function tierSettings(fields: WordFilterFields, tier: WordFilterTier): WordFilterTierSettings {
	return {
		enabled: fields[tier],
		actions: fields[`${tier}Actions`],
		timeoutMinutes: fields[`${tier}Timeout`],
		names: fields[`${tier}Names`],
		exemptRoleIds: fields[`${tier}ExemptRoleIds`],
		exemptChannelIds: fields[`${tier}ExemptChannelIds`],
	};
}

/** The rules a list follows once it catches something, apart from whether it is on and whom it leaves alone. */
export type WordFilterRules = Pick<WordFilterTierSettings, "actions" | "timeoutMinutes" | "names">;

function rulesOf(fields: WordFilterFields, tier: WordFilterTier): WordFilterRules {
	const { actions, timeoutMinutes, names } = tierSettings(fields, tier);
	return { actions, timeoutMinutes, names };
}

function sameRules(a: WordFilterRules, b: WordFilterRules): boolean {
	return (
		a.timeoutMinutes === b.timeoutMinutes &&
		a.names === b.names &&
		WORD_ACTIONS.every((action) => a.actions.includes(action) === b.actions.includes(action))
	);
}

function exemptsNobody(fields: WordFilterFields, tier: WordFilterTier): boolean {
	return fields[`${tier}ExemptRoleIds`].length === 0 && fields[`${tier}ExemptChannelIds`].length === 0;
}

/** The list whose rules stand for the whole filter: the worst one switched on. */
function leadTier(fields: WordFilterFields): WordFilterTier {
	return WORD_TIERS.find((tier) => fields[tier]) ?? "slurs";
}

/** The one set of rules the filter shows while its lists agree. */
export function sharedRules(fields: WordFilterFields): WordFilterRules {
	return rulesOf(fields, leadTier(fields));
}

/** Whether every switched-on list is handled alike, so one set of rules says all there is to say. */
export function handledAlike(fields: WordFilterFields): boolean {
	const shared = sharedRules(fields);
	return WORD_TIERS.filter((tier) => fields[tier]).every(
		(tier) => sameRules(rulesOf(fields, tier), shared) && exemptsNobody(fields, tier),
	);
}

/** Whether a list takes the shared rules: a switched-off one somebody set up differently keeps what they chose. */
function followsShared(fields: WordFilterFields, tier: WordFilterTier): boolean {
	const rules = rulesOf(fields, tier);
	return (
		exemptsNobody(fields, tier) &&
		(sameRules(rules, sharedRules(fields)) || sameRules(rules, rulesOf(WORD_FILTER_DEFAULTS, tier)))
	);
}

/** The stored fields that give these lists these rules. */
export function rulesPatch(tiers: readonly WordFilterTier[], rules: Partial<WordFilterRules>): WordFilterPatch {
	const patch: Record<string, unknown> = {};
	for (const tier of tiers) {
		if (rules.actions !== undefined) patch[`${tier}Actions`] = [...rules.actions];
		if (rules.timeoutMinutes !== undefined) patch[`${tier}Timeout`] = rules.timeoutMinutes;
		if (rules.names !== undefined) patch[`${tier}Names`] = rules.names;
	}
	return patch;
}

/** Changes the shared rules, on every switched-on list and on the switched-off ones that follow them. */
export function sharedRulesPatch(fields: WordFilterFields, change: Partial<WordFilterRules>): WordFilterPatch {
	const rules = { ...sharedRules(fields), ...change };
	return rulesPatch(
		WORD_TIERS.filter((tier) => fields[tier] || followsShared(fields, tier)),
		rules,
	);
}

/** Switches a list on or off; one switched on beside lists that are handled alike joins them. */
export function listSwitchPatch(fields: WordFilterFields, tier: WordFilterTier, on: boolean): WordFilterPatch {
	const alone = !WORD_TIERS.some((other) => fields[other]);
	if (!on || alone || !handledAlike(fields) || !followsShared(fields, tier)) return { [tier]: on };
	return { [tier]: on, ...rulesPatch([tier], sharedRules(fields)) };
}

/**
 * Gives every switched-on list the lead list's rules. A role or channel that all of them skipped stays skipped; one that
 * only some skipped is checked again. Null when there is no room to keep the skipped ones.
 */
export function handleAlikePatch(fields: WordFilterFields): WordFilterPatch | null {
	const on = WORD_TIERS.filter((tier) => fields[tier]);
	const joined = (every: readonly string[], lists: readonly string[][]): string[] => {
		const [first = [], ...rest] = lists;
		return [...new Set([...every, ...first.filter((id) => rest.every((list) => list.includes(id)))])];
	};
	const exemptRoleIds = joined(
		fields.exemptRoleIds,
		on.map((tier) => fields[`${tier}ExemptRoleIds`]),
	);
	const exemptChannelIds = joined(
		fields.exemptChannelIds,
		on.map((tier) => fields[`${tier}ExemptChannelIds`]),
	);
	if (
		exemptRoleIds.length > WORD_FILTER_LIMITS.maxExemptRoles ||
		exemptChannelIds.length > WORD_FILTER_LIMITS.maxExemptChannels
	) {
		return null;
	}

	const cleared = Object.fromEntries(
		on.flatMap((tier) => [
			[`${tier}ExemptRoleIds`, []],
			[`${tier}ExemptChannelIds`, []],
		]),
	) as WordFilterPatch;
	return { ...rulesPatch(on, sharedRules(fields)), ...cleared, exemptRoleIds, exemptChannelIds };
}

const timeout = z.union(WORD_TIMEOUT_MINUTES.map((minutes) => z.literal(minutes))).nullable();
const actions = z.array(z.enum(WORD_ACTIONS)).max(WORD_ACTIONS.length);
const roles = z.array(snowflake).max(WORD_FILTER_LIMITS.maxExemptRoles);
const channels = z.array(snowflake).max(WORD_FILTER_LIMITS.maxExemptChannels);
const word = plainLine(WORD_FILTER_LIMITS.minWordLength, WORD_FILTER_LIMITS.maxWordLength).refine(
	(value) => /\p{L}/u.test(value),
	"a word needs a letter",
);

export const wordFilterPatch = z
	.object({
		slurs: z.boolean(),
		slursActions: actions,
		slursTimeout: timeout,
		slursNames: z.boolean(),
		slursExemptRoleIds: roles,
		slursExemptChannelIds: channels,
		custom: z.boolean(),
		customActions: actions,
		customTimeout: timeout,
		customNames: z.boolean(),
		customExemptRoleIds: roles,
		customExemptChannelIds: channels,
		profanity: z.boolean(),
		profanityActions: actions,
		profanityTimeout: timeout,
		profanityNames: z.boolean(),
		profanityExemptRoleIds: roles,
		profanityExemptChannelIds: channels,
		customWords: z.array(word).max(WORD_FILTER_LIMITS.maxCustomWords),
		allowWords: z.array(word).max(WORD_FILTER_LIMITS.maxAllowWords),
		exemptRoleIds: roles,
		exemptChannelIds: channels,
		alertChannelId: snowflake.nullable(),
		checkEdits: z.boolean(),
		nativeSync: z.boolean(),
	})
	.partial()
	.refine((patch) => Object.values(patch).some((value) => value !== undefined), "nothing to change");

export type WordFilterPatch = z.infer<typeof wordFilterPatch>;

/** Every field a put-back or a backup may carry. */
export const WORD_FILTER_FIELDS = Object.keys(WORD_FILTER_DEFAULTS) as (keyof WordFilterFields)[];

function listOf<T extends string>(stored: unknown, allowed: readonly T[] | null, fallback: T[]): T[] {
	if (!Array.isArray(stored)) return [...fallback];
	const kept = stored.filter((value): value is T => typeof value === "string");
	return allowed === null ? kept : kept.filter((value) => allowed.includes(value));
}

/** Reads a stored record back whole, so a record from before a field existed, or a hand-edited one, reads sensibly. */
export function wordFilterOf(stored: Partial<Record<keyof WordFilterFields, unknown>> | null): WordFilterFields {
	const fields: Record<string, unknown> = { ...WORD_FILTER_DEFAULTS };
	if (stored === null) return fields as unknown as WordFilterFields;

	for (const key of WORD_FILTER_FIELDS) {
		const value = stored[key];
		const fallback = WORD_FILTER_DEFAULTS[key];
		if (typeof fallback === "boolean") fields[key] = typeof value === "boolean" ? value : fallback;
		else if (key.endsWith("Actions")) fields[key] = listOf(value, WORD_ACTIONS, fallback as WordFilterAction[]);
		else if (key.endsWith("Timeout")) fields[key] = WORD_TIMEOUT_MINUTES.find((minutes) => minutes === value) ?? null;
		else if (key === "alertChannelId") fields[key] = typeof value === "string" ? value : null;
		else fields[key] = listOf(value, null, fallback as string[]);
	}
	return fields as unknown as WordFilterFields;
}
