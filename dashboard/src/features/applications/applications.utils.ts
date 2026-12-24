import {
	type AnswerProblemCode,
	type ApplicationQuestion,
	clashes,
	type ApplicationStatus,
	BUILT_IN_CRITERIA,
	type Criterion,
	type EligibilityCheck,
	type EligibilityKind,
	isWholePeriod,
	type QuestionProblem,
	type QuestionType,
	type Rating,
	type ReviewAction,
	type ReviewFilter,
	type TimePeriod,
	type VoteChoice,
	type Weekday,
	type WeeklyAvailability,
	WRITTEN_TYPES,
} from "@testify/shared";
import { type TFunction } from "i18next";
import { type BadgeTone } from "@/components/primitives";
import { type TranslationKey } from "@/i18n";

export const STATUS_LABEL: Readonly<Record<ApplicationStatus, TranslationKey>> = {
	draft: "applications.statusDraft",
	submitted: "applications.statusSubmitted",
	reviewing: "applications.statusReviewing",
	interview: "applications.statusInterview",
	accepted: "applications.statusAccepted",
	rejected: "applications.statusRejected",
	withdrawn: "applications.statusWithdrawn",
	expired: "applications.statusExpired",
};

export const STATUS_TONE: Readonly<Record<ApplicationStatus, BadgeTone>> = {
	draft: "muted",
	submitted: "warning",
	reviewing: "warning",
	interview: "warning",
	accepted: "success",
	rejected: "danger",
	withdrawn: "muted",
	expired: "muted",
};

export const FILTER_LABEL: Readonly<Record<ReviewFilter, TranslationKey>> = {
	waiting: "applications.filterWaiting",
	all: "applications.filterAll",
	submitted: "applications.filterSubmitted",
	reviewing: "applications.filterReviewing",
	interview: "applications.statusInterview",
	accepted: "applications.statusAccepted",
	rejected: "applications.statusRejected",
	withdrawn: "applications.statusWithdrawn",
	expired: "applications.statusExpired",
};

export const TYPE_LABEL: Readonly<Record<QuestionType, TranslationKey>> = {
	short: "applications.typeShort",
	long: "applications.typeLong",
	single: "applications.typeSingle",
	multiple: "applications.typeMultiple",
	checkbox: "applications.typeCheckbox",
	info: "applications.typeInfo",
	availability: "applications.typeAvailability",
	scenario: "applications.typeScenario",
	image_scenario: "applications.typeImageScenario",
	knowledge: "applications.typeKnowledge",
};

export const VOTE_LABEL: Readonly<Record<VoteChoice, TranslationKey>> = {
	approve: "applications.voteApprove",
	reject: "applications.voteReject",
	interview: "applications.voteInterview",
	abstain: "applications.voteAbstain",
};

export const RATING_LABEL: Readonly<Record<Rating, TranslationKey>> = {
	excellent: "applications.ratingExcellent",
	good: "applications.ratingGood",
	needs_work: "applications.ratingNeedsWork",
	unsatisfactory: "applications.ratingUnsatisfactory",
};

export const ACTION_LABEL: Readonly<Record<ReviewAction, TranslationKey>> = {
	view: "applications.actionView",
	vote: "applications.actionVote",
	note: "applications.actionNote",
	interview: "applications.actionInterview",
	decide: "applications.actionDecide",
};

const CRITERION_LABEL: Readonly<Record<(typeof BUILT_IN_CRITERIA)[number], TranslationKey>> = {
	rules: "applications.criterionRules",
	tools: "applications.criterionTools",
	judgement: "applications.criterionJudgement",
	communication: "applications.criterionCommunication",
	maturity: "applications.criterionMaturity",
	conflict: "applications.criterionConflict",
	confidentiality: "applications.criterionConfidentiality",
	overall: "applications.criterionOverall",
};

const isBuiltIn = (id: string): id is (typeof BUILT_IN_CRITERIA)[number] =>
	(BUILT_IN_CRITERIA as readonly string[]).includes(id);

/** A criterion the server named is shown as named; a built-in one left unnamed is drawn in the reader's language. */
export function criterionName(criterion: Criterion, t: TFunction): string {
	if (criterion.label !== "") return criterion.label;
	return isBuiltIn(criterion.id) ? t(CRITERION_LABEL[criterion.id]) : criterion.id;
}

export const WEEKDAY_LABEL: Readonly<Record<Weekday, TranslationKey>> = {
	mon: "applications.dayMon",
	tue: "applications.dayTue",
	wed: "applications.dayWed",
	thu: "applications.dayThu",
	fri: "applications.dayFri",
	sat: "applications.daySat",
	sun: "applications.daySun",
};

const ANSWER_PROBLEM: Readonly<Record<AnswerProblemCode, TranslationKey>> = {
	required: "applications.problemRequired",
	too_short: "applications.problemTooShort",
	too_long: "applications.problemTooLong",
	unknown_choice: "applications.problemUnknownChoice",
	one_choice: "applications.problemOneChoice",
	must_confirm: "applications.problemMustConfirm",
	overlap: "applications.problemOverlap",
	unfinished_time: "applications.problemUnfinishedTime",
};

export function answerProblemText(code: AnswerProblemCode, limit: number | undefined, t: TFunction): string {
	return t(ANSWER_PROBLEM[code], { limit: limit ?? 0 });
}

/** The server words an answer refusal as `code` or `code:limit`, keyed by the question it is about. */
export function readAnswerIssue(message: string): { code: AnswerProblemCode; limit?: number } | null {
	const [code = "", limit] = message.split(":");
	if (!(code in ANSWER_PROBLEM)) return null;
	return limit === undefined
		? { code: code as AnswerProblemCode }
		: { code: code as AnswerProblemCode, limit: Number(limit) };
}

export const QUESTION_PROBLEM_LABEL: Readonly<Record<QuestionProblem, TranslationKey>> = {
	few_options: "applications.qProblemFewOptions",
	duplicate_option: "applications.qProblemDuplicateOption",
	no_answer: "applications.qProblemNoAnswer",
	unknown_answer: "applications.qProblemUnknownAnswer",
	many_answers: "applications.qProblemManyAnswers",
	answers_not_knowledge: "applications.qProblemAnswersNotKnowledge",
	no_picture: "applications.qProblemNoPicture",
	min_over_max: "applications.qProblemMinOverMax",
	short_too_long: "applications.qProblemShortTooLong",
};

const ELIGIBILITY_LABEL: Readonly<Record<EligibilityKind, TranslationKey>> = {
	member: "applications.checkMember",
	open: "applications.checkOpen",
	active: "applications.checkActive",
	cooldown: "applications.checkCooldown",
	level: "applications.checkLevel",
	memberDays: "applications.checkMemberDays",
	accountDays: "applications.checkAccountDays",
	age: "applications.checkAge",
	mfa: "applications.checkMfa",
};

export function eligibilityText(check: EligibilityCheck, t: TFunction, when: (iso: string) => string): string {
	return t(ELIGIBILITY_LABEL[check.kind], {
		need: check.need ?? 0,
		count: check.need ?? 0,
		have: check.have ?? 0,
		when: check.until === undefined ? "" : when(check.until),
	});
}

export const ELIGIBILITY_STATE_LABEL: Readonly<Record<EligibilityCheck["state"], TranslationKey>> = {
	pass: "applications.statePass",
	fail: "applications.stateFail",
	unknown: "applications.stateUnknown",
	confirm: "applications.stateConfirm",
};

/* ─── Questions ─────────────────────────────────────────────────────────────────────────────────────────────────── */

/** A short id unique among `taken`, from the browser's own randomness. */
export function freshId(taken: Iterable<string>): string {
	const used = new Set(taken);
	for (;;) {
		const bytes = crypto.getRandomValues(new Uint8Array(6));
		const id = Array.from(bytes, (byte) => (byte % 36).toString(36)).join("");
		if (!used.has(id)) return id;
	}
}

export function blankQuestion(type: QuestionType, id: string, title: string): ApplicationQuestion {
	const choice = type === "single" || type === "multiple" || type === "knowledge";
	return {
		id,
		type,
		title,
		description: "",
		required: type !== "info",
		minLength: null,
		maxLength: null,
		options: choice
			? [
					{ id: "a", label: "" },
					{ id: "b", label: "" },
				]
			: [],
		correct: [],
		allowMany: false,
		imageId: null,
		rubric: "",
		expected: "",
	};
}

/** Changing a question's type keeps what still fits it and drops what the new type cannot hold. */
export function retyped(question: ApplicationQuestion, type: QuestionType): ApplicationQuestion {
	const fresh = blankQuestion(type, question.id, question.title);
	return {
		...fresh,
		description: question.description,
		required: type === "info" ? false : question.required,
		options: fresh.options.length > 0 && question.options.length >= 2 ? question.options : fresh.options,
		minLength: WRITTEN_TYPES.includes(type) ? question.minLength : null,
		maxLength: WRITTEN_TYPES.includes(type) ? question.maxLength : null,
		rubric: question.rubric,
		expected: question.expected,
	};
}

export function moved<T>(items: readonly T[], from: number, to: number): T[] {
	if (to < 0 || to >= items.length) return [...items];
	const next = [...items];
	const [item] = next.splice(from, 1);
	if (item !== undefined) next.splice(to, 0, item);
	return next;
}

interface BankEntry {
	key: string;
	type: QuestionType;
	title: TranslationKey;
	description?: TranslationKey;
	rubric?: TranslationKey;
	options?: readonly TranslationKey[];
	/** Which option is right, by its place, for a knowledge check. */
	right?: number;
}

/** Suggestions a manager adds and then edits; every word is translated at the moment it is added. */
export const QUESTION_BANK: readonly BankEntry[] = [
	{ key: "why", type: "long", title: "applications.bankWhy", rubric: "applications.bankWhyRubric" },
	{ key: "experience", type: "long", title: "applications.bankExperience" },
	{
		key: "hours",
		type: "single",
		title: "applications.bankHours",
		options: ["applications.bankHoursFew", "applications.bankHoursSome", "applications.bankHoursMany"],
	},
	{ key: "available", type: "availability", title: "applications.bankAvailable" },
	{ key: "argument", type: "scenario", title: "applications.bankArgument", rubric: "applications.bankArgumentRubric" },
	{ key: "raid", type: "scenario", title: "applications.bankRaid", rubric: "applications.bankRaidRubric" },
	{ key: "friend", type: "scenario", title: "applications.bankFriend", rubric: "applications.bankFriendRubric" },
	{ key: "screenshot", type: "image_scenario", title: "applications.bankScreenshot" },
	{
		key: "doxx",
		type: "knowledge",
		title: "applications.bankDoxx",
		options: ["applications.bankDoxxIgnore", "applications.bankDoxxDelete", "applications.bankDoxxReply"],
		right: 1,
	},
	{ key: "strength", type: "short", title: "applications.bankStrength" },
	{ key: "rules", type: "checkbox", title: "applications.bankRules" },
	{ key: "privacy", type: "info", title: "applications.bankPrivacy", description: "applications.bankPrivacyBody" },
];

const READY_SET = ["privacy", "why", "experience", "available", "argument", "friend", "doxx", "rules"];

/** A whole form to start from: long enough to choose by, short enough to finish on a phone. */
export function readySet(t: TFunction): ApplicationQuestion[] {
	const ids: string[] = [];
	return READY_SET.flatMap((key) => QUESTION_BANK.filter((entry) => entry.key === key)).map((entry) => {
		const id = freshId(ids);
		ids.push(id);
		return fromBank(entry, id, t);
	});
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz";

export function fromBank(entry: BankEntry, id: string, t: TFunction): ApplicationQuestion {
	const question = blankQuestion(entry.type, id, t(entry.title));
	return {
		...question,
		description: entry.description === undefined ? "" : t(entry.description),
		rubric: entry.rubric === undefined ? "" : t(entry.rubric),
		options:
			entry.options === undefined
				? question.options
				: entry.options.map((label, index) => ({ id: LETTERS.charAt(index), label: t(label) })),
		correct: entry.right === undefined ? [] : [LETTERS.charAt(entry.right)],
	};
}

const LONG_QUESTIONS = 12;
const LONG_MINUTES = 15;

/** Past this most people on a phone give up, so whoever is writing the form is told. */
export function isLongForm(questions: readonly { type: QuestionType }[]): boolean {
	return (
		questions.filter(({ type }) => type !== "info").length > LONG_QUESTIONS || minutesToFill(questions) > LONG_MINUTES
	);
}

/* ─── Availability ──────────────────────────────────────────────────────────────────────────────────────────────── */

export function withPeriod(week: WeeklyAvailability, day: Weekday, period: TimePeriod): WeeklyAvailability {
	return { ...week, [day]: [...week[day], period] };
}

export function withoutPeriod(week: WeeklyAvailability, day: Weekday, index: number): WeeklyAvailability {
	return { ...week, [day]: week[day].filter((_, at) => at !== index) };
}

export function changedPeriod(
	week: WeeklyAvailability,
	day: Weekday,
	index: number,
	period: TimePeriod,
): WeeklyAvailability {
	return { ...week, [day]: week[day].map((existing, at) => (at === index ? period : existing)) };
}

function hourFrom(hour: number): TimePeriod {
	const write = (value: number): string => `${String(value % 24).padStart(2, "0")}:00`;
	return { start: write(hour), end: write(hour + 1) };
}

/**
 * A sensible next period: the evening for an empty day, an hour after the day's last otherwise, or the latest hour
 * nothing else in the week takes; null when the day is full.
 */
export function nextPeriod(week: WeeklyAvailability, day: Weekday): TimePeriod | null {
	const whole = week[day].filter(isWholePeriod);
	const ends = whole.map(({ start, end }) => (end <= start ? 24 : Math.ceil(Number(end.replace(":", ".")))));
	const last = Math.max(...ends);
	const offered = [
		...(whole.length === 0 ? [{ start: "18:00", end: "21:00" }] : [last + 1, last].filter((h) => h < 24).map(hourFrom)),
		...Array.from({ length: 24 }, (_, index) => hourFrom(23 - index)),
	];
	return offered.find((period) => !clashes(week, day, period)) ?? null;
}

/* ─── The form, a step at a time ────────────────────────────────────────────────────────────────────────────────── */

const PER_STEP = 5;

/** Questions in steps of a few each; an information section always starts a step of its own. */
export function stepsOf<Question extends { type: QuestionType }>(questions: readonly Question[]): Question[][] {
	const steps: Question[][] = [];
	let current: Question[] = [];
	for (const question of questions) {
		const answers = current.filter((item) => item.type !== "info").length;
		if (current.length > 0 && (question.type === "info" || answers >= PER_STEP)) {
			steps.push(current);
			current = [];
		}
		current.push(question);
	}
	if (current.length > 0) steps.push(current);
	return steps;
}

const MINUTES_EACH: Readonly<Record<QuestionType, number>> = {
	short: 1,
	long: 3,
	single: 0.5,
	multiple: 0.5,
	checkbox: 0.25,
	info: 0.5,
	availability: 1,
	scenario: 3,
	image_scenario: 3,
	knowledge: 0.5,
};

/** A rough guess at how long a form takes to fill in, for the applicant to plan by and its author to weigh. */
export function minutesToFill(questions: readonly { type: QuestionType }[]): number {
	return Math.max(1, Math.round(questions.reduce((sum, { type }) => sum + MINUTES_EACH[type], 0)));
}
