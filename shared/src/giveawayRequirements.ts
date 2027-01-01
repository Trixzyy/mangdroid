import { z } from "zod";
import { INSIGHTS_LIMITS } from "./insights";
import { LEVEL_LIMITS } from "./levelling";
import { type Problem, problem } from "./problems";
import { snowflake } from "./schemas";
import { plainLine } from "./text";

/** What a giveaway can ask of whoever enters, declared once for the command, its panel, the dashboard and the check. */

export const REQUIREMENT_LIMITS = {
	maxPerGiveaway: 10,
	maxRoles: 5,
	maxQuestion: 200,
	maxAnswers: 10,
	maxAnswer: 100,
	/** A month is as far back as messages are counted. */
	maxWindowDays: INSIGHTS_LIMITS.retentionDays,
} as const;

/** Each kind that asks for a number, and how high it goes. */
export const COUNT_KINDS = {
	accountAge: { max: 1825, start: 30 },
	memberFor: { max: 1825, start: 7 },
	invites: { max: 100, start: 1 },
	level: { max: LEVEL_LIMITS.maxRewardLevel, start: 5 },
	streak: { max: 30, start: 7 },
	quests: { max: 1000, start: 5 },
	prestige: { max: 10, start: 1 },
	catches: { max: 35, start: 10 },
	noWin: { max: 365, start: 30 },
	cleanRecord: { max: 365, start: 30 },
} as const;

/** Each kind that asks for a number within the last so many days. */
export const WINDOW_KINDS = {
	messages: { max: 10_000, start: 50, days: 7 },
	activeDays: { max: INSIGHTS_LIMITS.retentionDays, start: 3, days: 7 },
} as const;

export const ROLE_KINDS = ["roles", "notRoles"] as const;

export const SWITCH_KINDS = ["booster", "serverTag"] as const;

/** In the order they are offered and listed. */
export const REQUIREMENT_KINDS = [
	"level",
	"messages",
	"activeDays",
	"roles",
	"notRoles",
	"booster",
	"serverTag",
	"memberFor",
	"accountAge",
	"invites",
	"streak",
	"quests",
	"prestige",
	"catches",
	"noWin",
	"cleanRecord",
	"question",
] as const;

export type RequirementKind = (typeof REQUIREMENT_KINDS)[number];

export type CountKind = keyof typeof COUNT_KINDS;

export type WindowKind = keyof typeof WINDOW_KINDS;

export type RoleKind = (typeof ROLE_KINDS)[number];

export type SwitchKind = (typeof SWITCH_KINDS)[number];

/** Kinds that keep somebody out, which hold even where any one of the others is enough. */
const EXCLUDING: readonly RequirementKind[] = ["notRoles", "noWin", "cleanRecord"];

/** Kinds somebody can stop meeting, which are looked at again when the winners are drawn. */
const LASTING: readonly RequirementKind[] = ["roles", "notRoles", "booster", "serverTag"];

export const isExcluding = (kind: RequirementKind): boolean => EXCLUDING.includes(kind);

export const isLasting = (kind: RequirementKind): boolean => LASTING.includes(kind);

export const isCountKind = (kind: string): kind is CountKind => Object.hasOwn(COUNT_KINDS, kind);

export const isWindowKind = (kind: string): kind is WindowKind => Object.hasOwn(WINDOW_KINDS, kind);

export const isRoleKind = (kind: string): kind is RoleKind => (ROLE_KINDS as readonly string[]).includes(kind);

export const isSwitchKind = (kind: string): kind is SwitchKind => (SWITCH_KINDS as readonly string[]).includes(kind);

export const isRequirementKind = (kind: string): kind is RequirementKind =>
	(REQUIREMENT_KINDS as readonly string[]).includes(kind);

const roleIds = z
	.array(snowflake)
	.min(1)
	.max(REQUIREMENT_LIMITS.maxRoles)
	.refine((ids) => new Set(ids).size === ids.length, "names a role twice");

const requirement = z.union([
	z
		.object({ kind: z.enum(Object.keys(COUNT_KINDS) as CountKind[]), count: z.number().int().min(1) })
		.refine(({ kind, count }) => count <= COUNT_KINDS[kind].max, "is too high"),
	z
		.object({
			kind: z.enum(Object.keys(WINDOW_KINDS) as WindowKind[]),
			count: z.number().int().min(1),
			days: z.number().int().min(1).max(REQUIREMENT_LIMITS.maxWindowDays),
		})
		.refine(({ kind, count }) => count <= WINDOW_KINDS[kind].max, "is too high")
		.refine(({ kind, count, days }) => kind !== "activeDays" || count <= days, "asks for more days than there are"),
	/** `all` asks for every one of them rather than any one. */
	z.object({ kind: z.literal("roles"), roleIds, all: z.boolean().default(false) }),
	z.object({ kind: z.literal("notRoles"), roleIds }),
	z.object({ kind: z.enum(SWITCH_KINDS) }),
	z.object({
		kind: z.literal("question"),
		question: plainLine(1, REQUIREMENT_LIMITS.maxQuestion),
		/** Any one of these is right. */
		answers: z
			.array(plainLine(1, REQUIREMENT_LIMITS.maxAnswer))
			.min(1)
			.max(REQUIREMENT_LIMITS.maxAnswers)
			.refine((answers) => answers.every((answer) => answerKey(answer) !== ""), "needs a letter or a number"),
	}),
]);

export type GiveawayRequirement = z.output<typeof requirement>;

export type QuestionRequirement = Extract<GiveawayRequirement, { kind: "question" }>;

export const giveawayRequirements = z
	.array(requirement)
	.max(REQUIREMENT_LIMITS.maxPerGiveaway)
	.refine((all) => new Set(all.map(({ kind }) => kind)).size === all.length, "asks for the same thing twice");

/** An answer without its capitals, accents, punctuation or spaces, so typing it slightly differently still counts. */
export function answerKey(answer: string): string {
	return answer
		.normalize("NFKD")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}\p{Extended_Pictographic}]/gu, "");
}

export function isRightAnswer({ answers }: QuestionRequirement, typed: string): boolean {
	const key = answerKey(typed);
	return key !== "" && answers.some((answer) => answerKey(answer) === key);
}

/** Replaces the one of the same kind, and keeps the order they are listed in. */
export function withRequirement(all: readonly GiveawayRequirement[], next: GiveawayRequirement): GiveawayRequirement[] {
	return [...withoutRequirement(all, next.kind), next].toSorted(
		(a, b) => REQUIREMENT_KINDS.indexOf(a.kind) - REQUIREMENT_KINDS.indexOf(b.kind),
	);
}

export function withoutRequirement(all: readonly GiveawayRequirement[], kind: RequirementKind): GiveawayRequirement[] {
	return all.filter((entry) => entry.kind !== kind);
}

const outside = (count: number, max: number): boolean => !Number.isInteger(count) || count < 1 || count > max;

/** Why one cannot be saved as it stands, for a form still being filled in. */
export function requirementProblem(entry: GiveawayRequirement): Problem | null {
	if ("roleIds" in entry) {
		const count = entry.roleIds.length;
		return count === 0 || count > REQUIREMENT_LIMITS.maxRoles
			? problem("giveaway.requirementRoles", { max: REQUIREMENT_LIMITS.maxRoles })
			: null;
	}
	if (entry.kind === "question") {
		const answers = entry.answers.filter((answer) => answerKey(answer) !== "");
		if (entry.question.trim() === "" || answers.length === 0) return problem("giveaway.requirementQuestion");
		const tooLong =
			entry.question.length > REQUIREMENT_LIMITS.maxQuestion ||
			entry.answers.length > REQUIREMENT_LIMITS.maxAnswers ||
			entry.answers.some((answer) => answer.length > REQUIREMENT_LIMITS.maxAnswer);
		return tooLong
			? problem("giveaway.requirementQuestionLength", {
					question: REQUIREMENT_LIMITS.maxQuestion,
					answers: REQUIREMENT_LIMITS.maxAnswers,
					answer: REQUIREMENT_LIMITS.maxAnswer,
				})
			: null;
	}
	if (!("count" in entry)) return null;
	const { max } = "days" in entry ? WINDOW_KINDS[entry.kind] : COUNT_KINDS[entry.kind];
	if (outside(entry.count, max)) return problem("giveaway.requirementCount", { max });
	if (!("days" in entry)) return null;
	if (outside(entry.days, REQUIREMENT_LIMITS.maxWindowDays)) {
		return problem("giveaway.requirementDays", { max: REQUIREMENT_LIMITS.maxWindowDays });
	}
	return entry.kind === "activeDays" && entry.count > entry.days ? problem("giveaway.requirementActiveDays") : null;
}

export function requirementsProblem(all: readonly GiveawayRequirement[]): Problem | null {
	if (all.length > REQUIREMENT_LIMITS.maxPerGiveaway) {
		return problem("giveaway.requirementLimit", { max: REQUIREMENT_LIMITS.maxPerGiveaway });
	}
	return all.map(requirementProblem).find((found) => found !== null) ?? null;
}

const number = (value: number): string => value.toLocaleString("en-GB");

const counted = (count: number, one: string, more = `${one}s`): string =>
	`${number(count)} ${count === 1 ? one : more}`;

const lastDays = (days: number): string => (days === 1 ? "today" : `in the last ${number(days)} days`);

const listed = (names: readonly string[], word: string): string =>
	names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${word} ${names.at(-1) ?? ""}`;

/** One line of the post, in the bot's own words, so the dashboard's preview shows exactly what members read. */
export function requirementText(entry: GiveawayRequirement, roleName: (roleId: string) => string): string {
	switch (entry.kind) {
		case "level":
			return `Level ${number(entry.count)} or higher`;
		case "messages":
			return `${counted(entry.count, "message")} sent here ${lastDays(entry.days)}`;
		case "activeDays":
			return entry.days === 1
				? "Chatted here today"
				: `Chatted here on ${counted(entry.count, "day")} of the last ${number(entry.days)}`;
		case "roles":
			return `The ${listed(entry.roleIds.map(roleName), entry.all ? "and" : "or")} role${entry.all && entry.roleIds.length > 1 ? "s" : ""}`;
		case "notRoles":
			return `Not for anyone with ${listed(entry.roleIds.map(roleName), "or")}`;
		case "booster":
			return "Boosting this server";
		case "serverTag":
			return "Wearing this server's tag";
		case "memberFor":
			return `In this server for at least ${counted(entry.count, "day")}`;
		case "accountAge":
			return `A Discord account at least ${counted(entry.count, "day")} old`;
		case "invites":
			return `Invited ${counted(entry.count, "person", "people")} who stayed`;
		case "streak":
			return `A \`/daily\` streak of ${counted(entry.count, "day")}`;
		case "quests":
			return `Finished ${counted(entry.count, "quest")}`;
		case "prestige":
			return `Prestige ${number(entry.count)} or higher`;
		case "catches":
			return `Found ${counted(entry.count, "kind")} of catch`;
		case "noWin":
			return `No giveaway won here in the last ${counted(entry.count, "day")}`;
		case "cleanRecord":
			return `No warnings or timeouts in the last ${counted(entry.count, "day")}`;
		case "question":
			return "The right answer to a question, asked when you press Enter";
	}
}

/** The heading over them on the post. */
export const requirementHeading = (any: boolean): string =>
	any ? "To enter, you need one of these" : "To enter, you need";

/** Said over the ones that always hold, when any one of the rest is enough. */
export const REQUIREMENT_ALWAYS = "And, whichever it is";

/** Those any one of which may be enough, and those that hold for everybody. */
export function splitRequirements(
	all: readonly GiveawayRequirement[],
	any: boolean,
): { needed: GiveawayRequirement[]; always: GiveawayRequirement[]; any: boolean } {
	const needed = all.filter(({ kind }) => !isExcluding(kind));
	if (!any || needed.length < 2) return { needed: [...all], always: [], any: false };
	return { needed, always: all.filter(({ kind }) => isExcluding(kind)), any: true };
}
