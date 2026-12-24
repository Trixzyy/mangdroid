import { z } from "zod";
import { pagination, snowflake } from "./schemas";
import { STAFF_LEVELS, type StaffLevel } from "./staff";
import { plainLine, plainText } from "./text";

/** Moderation applications: a server's questions, who may apply, and how staff vote on each application. */

export const APPLICATION_LIMITS = {
	maxQuestions: 40,
	maxOptions: 10,
	titleMax: 300,
	descriptionMax: 1_500,
	optionMax: 100,
	guidanceMax: 1_500,
	shortMax: 300,
	longMax: 4_000,
	panelTitleMax: 100,
	panelDescriptionMax: 1_500,
	buttonMax: 40,
	messageMax: 1_000,
	noteMax: 1_500,
	commentMax: 1_000,
	rubricMax: 12,
	criterionMax: 80,
	templatesPerServer: 10,
	templateNameMax: 60,
	/** One scenario picture; a phone screenshot is well under this. */
	imageMaxBytes: 2 * 1024 * 1024,
	imagesPerServer: 40,
	periodsPerDay: 4,
	maxReviewers: 15,
	minAge: { min: 13, max: 25 },
	maxLevel: 1_000,
	maxDays: 3_650,
	cooldownChoices: [0, 7, 14, 30, 60, 90],
	defaultCooldownDays: 30,
	/** How long a submitted application may wait for a decision before it expires. */
	expiryChoices: [7, 14, 30, 60, 90],
	defaultExpiryDays: 30,
	/** How long a draft nobody touches is kept. */
	draftChoices: [3, 7, 14, 30],
	defaultDraftDays: 14,
	/** How long a finished application is kept, so its decision can still be read. */
	retentionChoices: [30, 90, 180, 365],
	defaultRetentionDays: 180,
	perPage: 20,
	/** Uploads one person may make a minute; each is up to two megabytes. */
	uploadsPerMinute: 10,
	/** Drafts saved and applications sent a minute, by one person. */
	writesPerMinute: 30,
} as const;

export const QUESTION_TYPES = [
	"short",
	"long",
	"single",
	"multiple",
	"checkbox",
	"info",
	"availability",
	"scenario",
	"image_scenario",
	"knowledge",
] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];

/** Types that take a written answer, and so a length. */
export const WRITTEN_TYPES: readonly QuestionType[] = ["short", "long", "scenario", "image_scenario"];

/** Types answered by picking from options. */
export const CHOICE_TYPES: readonly QuestionType[] = ["single", "multiple", "knowledge"];

/** Types that carry guidance only staff read. */
export const GUIDED_TYPES: readonly QuestionType[] = ["scenario", "image_scenario", "knowledge"];

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export type Weekday = (typeof WEEKDAYS)[number];

export const APPLICATION_STATUSES = [
	"draft",
	"submitted",
	"reviewing",
	"interview",
	"accepted",
	"rejected",
	"withdrawn",
	"expired",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** Waiting on staff: what the inbox shows by default and what a decision can still be made on. */
export const UNDER_REVIEW: readonly ApplicationStatus[] = ["submitted", "reviewing", "interview"];

/** Finished, one way or another; nothing can change it any more. */
export const FINISHED: readonly ApplicationStatus[] = ["accepted", "rejected", "withdrawn", "expired"];

export const VOTE_CHOICES = ["approve", "reject", "interview", "abstain"] as const;

export type VoteChoice = (typeof VOTE_CHOICES)[number];

export const RATINGS = ["excellent", "good", "needs_work", "unsatisfactory"] as const;

export type Rating = (typeof RATINGS)[number];

/** What a staff level may be required for. Changing the settings is Manage Server's, never a level's. */
export const REVIEW_ACTIONS = ["view", "vote", "note", "interview", "decide"] as const;

export type ReviewAction = (typeof REVIEW_ACTIONS)[number];

export type ReviewLevels = Record<ReviewAction, StaffLevel>;

export const DEFAULT_REVIEW_LEVELS: Readonly<ReviewLevels> = {
	view: "moderator",
	vote: "moderator",
	note: "moderator",
	interview: "senior",
	decide: "admin",
};

/** Built-in rubric criteria; a stored criterion with one of these ids and no label is drawn in the reader's language. */
export const BUILT_IN_CRITERIA = [
	"rules",
	"tools",
	"judgement",
	"communication",
	"maturity",
	"conflict",
	"confidentiality",
	"overall",
] as const;

export interface Criterion {
	id: string;
	label: string;
}

export const DEFAULT_RUBRIC: readonly Criterion[] = BUILT_IN_CRITERIA.map((id) => ({ id, label: "" }));

export interface QuestionOption {
	id: string;
	label: string;
}

export interface ApplicationQuestion {
	/** Stable across edits, so a draft's answers follow the question they were written for. */
	id: string;
	type: QuestionType;
	title: string;
	description: string;
	required: boolean;
	minLength: number | null;
	maxLength: number | null;
	options: QuestionOption[];
	/** Knowledge questions only: the option ids that are right. Never sent to an applicant. */
	correct: string[];
	/** Knowledge questions only: whether more than one option may be picked. */
	allowMany: boolean;
	/** Image scenarios only: an uploaded picture of this server's. */
	imageId: string | null;
	/** What a good answer looks like, for staff. Never sent to an applicant. */
	rubric: string;
	/** The answer staff expect. Never sent to an applicant. */
	expected: string;
}

/** What an applicant is shown of a question: everything but what staff mark it against. */
export type ApplicantQuestion = Omit<ApplicationQuestion, "correct" | "rubric" | "expected">;

export interface TimePeriod {
	start: string;
	end: string;
}

export type WeeklyAvailability = Record<Weekday, TimePeriod[]>;

export interface Answer {
	text?: string | undefined;
	choices?: string[] | undefined;
	checked?: boolean | undefined;
	availability?: WeeklyAvailability | undefined;
}

export type Answers = Record<string, Answer>;

export interface EligibilityRules {
	/** The server level an applicant needs, read from levelling; null asks nothing. */
	minLevel: number | null;
	minMemberDays: number | null;
	minAccountDays: number | null;
	/** Asked as a statement the applicant confirms; no birth date is ever asked for or kept. */
	minAge: number | null;
	requireMfa: boolean;
}

export const NO_ELIGIBILITY: EligibilityRules = {
	minLevel: null,
	minMemberDays: null,
	minAccountDays: null,
	minAge: null,
	requireMfa: false,
};

export interface VotingRules {
	/** Distinct reviewers who must vote before a decision can follow the votes. */
	minReviewers: number;
	approvals: number;
	rejections: number;
	changeVotes: boolean;
	changeAssessments: boolean;
	/** When on, a decision is always made by somebody at the decide level; when off, the votes decide on their own. */
	confirmation: boolean;
}

export const DEFAULT_VOTING: VotingRules = {
	minReviewers: 2,
	approvals: 2,
	rejections: 2,
	changeVotes: true,
	changeAssessments: true,
	confirmation: true,
};

export interface CoverHours {
	week: WeeklyAvailability;
	timezone: string;
}

export interface ApplicationConfig {
	enabled: boolean;
	/** On, but taking nobody new for now. */
	closed: boolean;
	panelChannelId: string | null;
	reviewChannelId: string | null;
	panelTitle: string;
	panelDescription: string;
	buttonLabel: string;
	/** Given while an application waits, taken away once it is decided. */
	pendingRoleId: string | null;
	acceptedRoleId: string | null;
	cooldownDays: number;
	expiryDays: number;
	draftDays: number;
	retentionDays: number;
	notifyApplicant: boolean;
	interviews: boolean;
	/** Said to the applicant when the votes accept or reject on their own. */
	acceptMessage: string;
	rejectMessage: string;
	eligibility: EligibilityRules;
	voting: VotingRules;
	levels: ReviewLevels;
	rubric: Criterion[];
	/** The hours the team most needs somebody around, shown against each applicant's own; null marks none. */
	cover: CoverHours | null;
	questions: ApplicationQuestion[];
	/** Counts up on every change to the questions, so an edit made elsewhere meanwhile is noticed. */
	version: number;
}

export const DEFAULT_APPLICATION_CONFIG: ApplicationConfig = {
	enabled: false,
	closed: false,
	panelChannelId: null,
	reviewChannelId: null,
	panelTitle: "Join the moderation team",
	panelDescription:
		"We are looking for people to help keep this server friendly and safe. Read the requirements, then apply on the web.",
	buttonLabel: "Apply",
	pendingRoleId: null,
	acceptedRoleId: null,
	cooldownDays: APPLICATION_LIMITS.defaultCooldownDays,
	expiryDays: APPLICATION_LIMITS.defaultExpiryDays,
	draftDays: APPLICATION_LIMITS.defaultDraftDays,
	retentionDays: APPLICATION_LIMITS.defaultRetentionDays,
	notifyApplicant: true,
	interviews: true,
	acceptMessage: "Welcome to the team. A member of staff will be in touch with what happens next.",
	rejectMessage: "Thank you for applying. We are not taking your application further this time.",
	eligibility: NO_ELIGIBILITY,
	voting: DEFAULT_VOTING,
	levels: DEFAULT_REVIEW_LEVELS,
	rubric: [...DEFAULT_RUBRIC],
	cover: null,
	questions: [],
	version: 0,
};

/** What the settings screen reads: the configuration and what it can tell about it. */
export interface ApplicationSettings extends ApplicationConfig {
	canPostPanel: boolean;
	canPostReview: boolean;
	panelMessageUrl: string | null;
	/** Where members apply; null when this bot runs no website to apply on. */
	applyUrl: string | null;
	staffEnabled: boolean;
	levellingEnabled: boolean;
	waiting: number;
	images: ApplicationImageSummary[];
}

export interface ApplicationImageSummary {
	id: string;
	contentType: string;
	bytes: number;
	width: number;
	height: number;
}

export interface ApplicationTemplate {
	id: string;
	name: string;
	questions: number;
	createdAt: string;
}

/* ─── Validation ─────────────────────────────────────────────────────────────────────────────────────────────────── */

const SHORT_ID = /^[a-z0-9]{1,16}$/;
const IMAGE_ID = /^[a-f\d]{24}$/;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

const shortId = z.string().regex(SHORT_ID, "must be a short id");
const days = (choices: readonly number[]) =>
	z
		.number()
		.int()
		.refine((value) => choices.includes(value), "is not one of the offered lengths");

const questionOption = z.strictObject({ id: shortId, label: plainLine(1, APPLICATION_LIMITS.optionMax) });

export const questionSchema = z
	.strictObject({
		id: shortId,
		type: z.enum(QUESTION_TYPES),
		title: plainText(1, APPLICATION_LIMITS.titleMax),
		description: plainText(0, APPLICATION_LIMITS.descriptionMax),
		required: z.boolean(),
		minLength: z.number().int().min(0).max(APPLICATION_LIMITS.longMax).nullable(),
		maxLength: z.number().int().min(1).max(APPLICATION_LIMITS.longMax).nullable(),
		options: z.array(questionOption).max(APPLICATION_LIMITS.maxOptions),
		correct: z.array(shortId).max(APPLICATION_LIMITS.maxOptions),
		allowMany: z.boolean(),
		imageId: z.string().regex(IMAGE_ID, "must be an image id").nullable(),
		rubric: plainText(0, APPLICATION_LIMITS.guidanceMax),
		expected: plainText(0, APPLICATION_LIMITS.guidanceMax),
	})
	.superRefine((question, issues) => {
		for (const problem of questionProblems(question)) {
			issues.addIssue({ code: "custom", message: QUESTION_PROBLEM_TEXT[problem] });
		}
	});

/** Why a question cannot be saved, by code; each surface words them, and the API's own refusal reads `QUESTION_PROBLEM_TEXT`. */
export const QUESTION_PROBLEMS = [
	"few_options",
	"duplicate_option",
	"no_answer",
	"unknown_answer",
	"many_answers",
	"answers_not_knowledge",
	"no_picture",
	"min_over_max",
	"short_too_long",
] as const;

export type QuestionProblem = (typeof QUESTION_PROBLEMS)[number];

export const QUESTION_PROBLEM_TEXT: Readonly<Record<QuestionProblem, string>> = {
	few_options: "needs at least two options",
	duplicate_option: "has two options with one id",
	no_answer: "needs a right answer",
	unknown_answer: "marks an option it does not have",
	many_answers: "has more than one right answer",
	answers_not_knowledge: "only a knowledge question has right answers",
	no_picture: "needs a picture",
	min_over_max: "has a shortest answer longer than its longest",
	short_too_long: "allows more than a short answer can hold",
};

/** Why a question cannot be saved as it is, in the order a form would show them; empty when it can. */
export function questionProblems(question: ApplicationQuestion): QuestionProblem[] {
	const problems: QuestionProblem[] = [];
	const ids = question.options.map((option) => option.id);

	if (CHOICE_TYPES.includes(question.type)) {
		if (question.options.length < 2) problems.push("few_options");
		if (new Set(ids).size !== ids.length) problems.push("duplicate_option");
	}
	if (question.type === "knowledge") {
		if (question.correct.length === 0) problems.push("no_answer");
		if (question.correct.some((id) => !ids.includes(id))) problems.push("unknown_answer");
		if (!question.allowMany && question.correct.length > 1) problems.push("many_answers");
	} else if (question.correct.length > 0) {
		problems.push("answers_not_knowledge");
	}
	if (question.type === "image_scenario" && question.imageId === null) problems.push("no_picture");
	if (
		WRITTEN_TYPES.includes(question.type) &&
		question.minLength !== null &&
		question.maxLength !== null &&
		question.minLength > question.maxLength
	) {
		problems.push("min_over_max");
	}
	if (question.type === "short" && (question.maxLength ?? 0) > APPLICATION_LIMITS.shortMax) {
		problems.push("short_too_long");
	}
	return problems;
}

export const questionsBody = z.strictObject({
	questions: z
		.array(questionSchema)
		.max(APPLICATION_LIMITS.maxQuestions)
		.refine(
			(questions) => new Set(questions.map((q) => q.id)).size === questions.length,
			"has two questions with one id",
		),
	/** The version the editor started from; a save over somebody else's newer one is refused rather than lost. */
	version: z.number().int().min(0),
});

export type QuestionsBody = z.infer<typeof questionsBody>;

const criterion = z.strictObject({ id: shortId, label: plainLine(0, APPLICATION_LIMITS.criterionMax) });
const level = z.enum(STAFF_LEVELS);
const count = z.number().int().min(1).max(APPLICATION_LIMITS.maxReviewers);
const optionalDays = z.number().int().min(1).max(APPLICATION_LIMITS.maxDays).nullable();

export const eligibilitySchema = z.strictObject({
	minLevel: z.number().int().min(1).max(APPLICATION_LIMITS.maxLevel).nullable(),
	minMemberDays: optionalDays,
	minAccountDays: optionalDays,
	minAge: z.number().int().min(APPLICATION_LIMITS.minAge.min).max(APPLICATION_LIMITS.minAge.max).nullable(),
	requireMfa: z.boolean(),
});

/** An IANA zone the runtime knows, such as `Europe/London`; an offset alone breaks every clock change. */
export function isTimeZone(value: string): boolean {
	if (!/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+){0,2}$/.test(value) && value !== "UTC") return false;
	try {
		new Intl.DateTimeFormat("en", { timeZone: value });
		return true;
	} catch {
		return false;
	}
}

/** An end at or before the start is the next day's, so `22:00–02:00` is one night. */
const timePeriod = z.strictObject({ start: z.string().regex(TIME), end: z.string().regex(TIME) });

const dayPeriods = z.array(timePeriod).max(APPLICATION_LIMITS.periodsPerDay);

const availability = z.strictObject({
	mon: dayPeriods,
	tue: dayPeriods,
	wed: dayPeriods,
	thu: dayPeriods,
	fri: dayPeriods,
	sat: dayPeriods,
	sun: dayPeriods,
});

const timezone = z.string().max(64).refine(isTimeZone, "must be a time zone such as Europe/London");

export const coverHoursSchema = z.strictObject({
	week: availability.refine((week) => !overlaps(week), "has two times that overlap"),
	timezone,
});

export const applicationSettingsPatch = z
	.strictObject({
		enabled: z.boolean(),
		closed: z.boolean(),
		panelChannelId: snowflake.nullable(),
		reviewChannelId: snowflake.nullable(),
		panelTitle: plainLine(1, APPLICATION_LIMITS.panelTitleMax),
		panelDescription: plainText(1, APPLICATION_LIMITS.panelDescriptionMax),
		buttonLabel: plainLine(1, APPLICATION_LIMITS.buttonMax),
		pendingRoleId: snowflake.nullable(),
		acceptedRoleId: snowflake.nullable(),
		cooldownDays: days(APPLICATION_LIMITS.cooldownChoices),
		expiryDays: days(APPLICATION_LIMITS.expiryChoices),
		draftDays: days(APPLICATION_LIMITS.draftChoices),
		retentionDays: days(APPLICATION_LIMITS.retentionChoices),
		notifyApplicant: z.boolean(),
		interviews: z.boolean(),
		acceptMessage: plainText(1, APPLICATION_LIMITS.messageMax),
		rejectMessage: plainText(1, APPLICATION_LIMITS.messageMax),
		eligibility: eligibilitySchema,
		voting: z
			.strictObject({
				minReviewers: count,
				approvals: count,
				rejections: count,
				changeVotes: z.boolean(),
				changeAssessments: z.boolean(),
				confirmation: z.boolean(),
			})
			.refine((rules) => rules.approvals <= rules.minReviewers && rules.rejections <= rules.minReviewers, {
				message: "cannot need more votes one way than reviewers in all",
			}),
		levels: z.strictObject({ view: level, vote: level, note: level, interview: level, decide: level }),
		rubric: z
			.array(criterion)
			.max(APPLICATION_LIMITS.rubricMax)
			.refine((items) => new Set(items.map((item) => item.id)).size === items.length, "has two criteria with one id")
			.refine(
				(items) =>
					items.every((item) => item.label !== "" || (BUILT_IN_CRITERIA as readonly string[]).includes(item.id)),
				"has a criterion with no name",
			),
		cover: coverHoursSchema.nullable(),
	})
	.partial()
	.refine((patch) => Object.values(patch).some((value) => value !== undefined), "nothing to change");

export type ApplicationSettingsPatch = z.infer<typeof applicationSettingsPatch>;

export const templateBody = z.strictObject({
	name: plainLine(1, APPLICATION_LIMITS.templateNameMax),
	questions: questionsBody.shape.questions,
});

export const applicationIdParams = z.object({ applicationId: z.string().regex(/^[a-f\d]{24}$/, "must be an id") });
export const imageIdParams = z.object({ imageId: z.string().regex(IMAGE_ID, "must be an image id") });
export const templateIdParams = z.object({ templateId: z.string().regex(/^[a-f\d]{24}$/, "must be an id") });

const answer = z.strictObject({
	text: plainText(0, APPLICATION_LIMITS.longMax).optional(),
	choices: z.array(shortId).max(APPLICATION_LIMITS.maxOptions).optional(),
	checked: z.boolean().optional(),
	availability: availability.optional(),
});

export const draftBody = z.strictObject({
	answers: z
		.record(shortId, answer)
		.refine((answers) => Object.keys(answers).length <= APPLICATION_LIMITS.maxQuestions, "has too many answers"),
	timezone,
	ageConfirmed: z.boolean(),
});

export type DraftBody = z.infer<typeof draftBody>;

/** Sending carries the version of the form it was written against, so a form changed meanwhile is read again first. */
export const submitBody = draftBody.extend({ version: z.number().int().min(0) });

export type SubmitBody = z.infer<typeof submitBody>;

export const voteBody = z.strictObject({
	vote: z.enum(VOTE_CHOICES),
	comment: plainText(0, APPLICATION_LIMITS.commentMax),
});

export const noteBody = z.strictObject({ text: plainText(1, APPLICATION_LIMITS.noteMax) });

export const assessmentBody = z.strictObject({
	ratings: z.record(shortId, z.enum(RATINGS)),
	comment: plainText(0, APPLICATION_LIMITS.commentMax),
});

export const interviewBody = z.strictObject({ message: plainText(0, APPLICATION_LIMITS.messageMax) });

/** A rejection always says something to the applicant; an override always says why to staff. */
export const decisionBody = z
	.strictObject({
		status: z.enum(["accepted", "rejected"]),
		message: plainText(0, APPLICATION_LIMITS.messageMax),
		override: z.boolean(),
		explanation: plainText(0, APPLICATION_LIMITS.messageMax),
	})
	.refine((body) => body.status === "accepted" || body.message !== "", {
		message: "a rejection needs a message for the applicant",
		path: ["message"],
	})
	.refine((body) => !body.override || body.explanation !== "", {
		message: "going against the votes needs an explanation",
		path: ["explanation"],
	});

export type DecisionBody = z.infer<typeof decisionBody>;

export const REVIEW_FILTERS = [
	"waiting",
	"all",
	...APPLICATION_STATUSES.filter((status) => status !== "draft"),
] as const;

export type ReviewFilter = (typeof REVIEW_FILTERS)[number];

export const reviewListQuery = pagination.extend({
	status: z.enum(REVIEW_FILTERS).default("waiting"),
	perPage: z.coerce.number().int().min(1).max(50).default(APPLICATION_LIMITS.perPage),
});

/* ─── Answers ────────────────────────────────────────────────────────────────────────────────────────────────────── */

export type AnswerProblemCode =
	| "required"
	| "too_short"
	| "too_long"
	| "unknown_choice"
	| "one_choice"
	| "must_confirm"
	| "overlap"
	| "unfinished_time";

export interface AnswerProblem {
	questionId: string;
	code: AnswerProblemCode;
	/** The length a length problem is about. */
	limit?: number;
}

/** Whether a question takes an answer at all; information sections never do. */
export function answerable(question: Pick<ApplicationQuestion, "type">): boolean {
	return question.type !== "info";
}

/** The bounds a written answer is held to: its own, inside what its type can hold. */
export function lengthBounds(question: Pick<ApplicationQuestion, "type" | "minLength" | "maxLength">): {
	min: number;
	max: number;
} {
	const ceiling = question.type === "short" ? APPLICATION_LIMITS.shortMax : APPLICATION_LIMITS.longMax;
	return { min: question.minLength ?? 0, max: Math.min(question.maxLength ?? ceiling, ceiling) };
}

function minutesOf(time: string): number {
	const [hours = "0", minutes = "0"] = time.split(":");
	return Number(hours) * 60 + Number(minutes);
}

export const MINUTES_IN_DAY = 1_440;
export const MINUTES_IN_WEEK = 7 * MINUTES_IN_DAY;

/** Whether both ends are written; a time box somebody cleared holds an empty string. */
export function isWholePeriod(period: TimePeriod): boolean {
	return TIME.test(period.start) && TIME.test(period.end);
}

/** A period in minutes from Monday 00:00, running past its own day when it ends at or before it starts. */
function spanOf(day: Weekday, period: TimePeriod): { start: number; end: number } {
	const midnight = WEEKDAYS.indexOf(day) * MINUTES_IN_DAY;
	const start = midnight + minutesOf(period.start);
	const end = midnight + minutesOf(period.end);
	return { start, end: end <= start ? end + MINUTES_IN_DAY : end };
}

/** Whether a time on `day` meets any other in the week, Sunday night running into Monday included. */
export function clashes(week: WeeklyAvailability, day: Weekday, period: TimePeriod): boolean {
	const span = spanOf(day, period);
	return WEEKDAYS.some((other) =>
		week[other].some((held) => {
			if (held === period || !isWholePeriod(held)) return false;
			const taken = spanOf(other, held);
			return [-MINUTES_IN_WEEK, 0, MINUTES_IN_WEEK].some(
				(shift) => span.start < taken.end + shift && taken.start + shift < span.end,
			);
		}),
	);
}

export function overlaps(week: WeeklyAvailability): boolean {
	return WEEKDAYS.some((day) => week[day].some((period) => isWholePeriod(period) && clashes(week, day, period)));
}

function wholeWeek(week: WeeklyAvailability): WeeklyAvailability {
	const whole = { ...week };
	for (const day of WEEKDAYS) whole[day] = week[day].filter(isWholePeriod);
	return whole;
}

function isEmpty(question: ApplicationQuestion | ApplicantQuestion, given: Answer | undefined): boolean {
	if (given === undefined) return true;
	switch (question.type) {
		case "single":
		case "multiple":
		case "knowledge":
			return (given.choices ?? []).length === 0;
		case "checkbox":
			return given.checked !== true;
		case "availability":
			return given.availability === undefined || WEEKDAYS.every((day) => given.availability?.[day].length === 0);
		case "short":
		case "long":
		case "scenario":
		case "image_scenario":
		case "info":
			return (given.text ?? "").trim() === "";
	}
}

/**
 * Every answer checked against the question it is for; `final` adds what only a sent application must have, so a draft
 * can be saved half written.
 */
export function answerProblems(
	questions: readonly (ApplicationQuestion | ApplicantQuestion)[],
	answers: Answers,
	final: boolean,
): AnswerProblem[] {
	const problems: AnswerProblem[] = [];

	for (const question of questions) {
		if (!answerable(question)) continue;
		const given = answers[question.id];
		const empty = isEmpty(question, given);

		if (empty) {
			if (final && question.required) {
				problems.push({ questionId: question.id, code: question.type === "checkbox" ? "must_confirm" : "required" });
			}
			continue;
		}

		if (WRITTEN_TYPES.includes(question.type)) {
			const length = (given?.text ?? "").length;
			const { min, max } = lengthBounds(question);
			if (length > max) problems.push({ questionId: question.id, code: "too_long", limit: max });
			else if (final && length < min) problems.push({ questionId: question.id, code: "too_short", limit: min });
		}

		if (CHOICE_TYPES.includes(question.type)) {
			const ids = new Set(question.options.map((option) => option.id));
			const choices = given?.choices ?? [];
			const many = question.type === "multiple" || (question.type === "knowledge" && question.allowMany);
			if (choices.some((choice) => !ids.has(choice)))
				problems.push({ questionId: question.id, code: "unknown_choice" });
			else if (!many && choices.length > 1) problems.push({ questionId: question.id, code: "one_choice" });
		}

		if (final && question.type === "availability" && given?.availability !== undefined) {
			const week = given.availability;
			if (WEEKDAYS.some((day) => !week[day].every(isWholePeriod))) {
				problems.push({ questionId: question.id, code: "unfinished_time" });
			} else if (overlaps(week)) problems.push({ questionId: question.id, code: "overlap" });
		}
	}

	return problems;
}

/**
 * Only the answers to questions that exist, in the shape each one takes, so nothing stray is ever stored; a time with
 * an end still missing waits until it has both.
 */
export function keptAnswers(
	questions: readonly (ApplicationQuestion | ApplicantQuestion)[],
	answers: Answers,
): Answers {
	const kept: Answers = {};
	for (const question of questions) {
		const given = Object.hasOwn(answers, question.id) ? answers[question.id] : undefined;
		if (given === undefined || !answerable(question)) continue;
		if (CHOICE_TYPES.includes(question.type)) kept[question.id] = { choices: [...new Set(given.choices ?? [])] };
		else if (question.type === "checkbox") kept[question.id] = { checked: given.checked === true };
		else if (question.type === "availability" && given.availability !== undefined) {
			kept[question.id] = { availability: wholeWeek(given.availability) };
		} else if (given.text !== undefined) kept[question.id] = { text: given.text };
	}
	return kept;
}

/** What an applicant may see of the questions; the right answers and the staff guidance stay behind. */
export function forApplicant(questions: readonly ApplicationQuestion[]): ApplicantQuestion[] {
	return questions.map(({ correct: _correct, rubric: _rubric, expected: _expected, ...shown }) => shown);
}

export interface KnowledgeScore {
	right: number;
	total: number;
}

/** Knowledge questions marked against the answers the server set; written answers are always judged by people. */
export function scoreKnowledge(questions: readonly ApplicationQuestion[], answers: Answers): KnowledgeScore | null {
	const marked = questions.filter((question) => question.type === "knowledge" && question.correct.length > 0);
	if (marked.length === 0) return null;

	const right = marked.filter((question) => {
		const picked = [...new Set(answers[question.id]?.choices ?? [])].sort();
		const correct = [...question.correct].sort();
		return picked.length === correct.length && picked.every((id, index) => id === correct[index]);
	}).length;
	return { right, total: marked.length };
}

/* ─── Eligibility ────────────────────────────────────────────────────────────────────────────────────────────────── */

export type EligibilityKind =
	"member" | "open" | "active" | "cooldown" | "level" | "memberDays" | "accountDays" | "age" | "mfa";

/** `confirm` is a statement the applicant makes when they send it; `unknown` is never read as a failure of theirs. */
export type EligibilityState = "pass" | "fail" | "unknown" | "confirm";

export interface EligibilityCheck {
	kind: EligibilityKind;
	state: EligibilityState;
	need?: number;
	have?: number | null;
	/** When a wait ends. */
	until?: string;
}

export interface EligibilityResult {
	eligible: boolean;
	checks: EligibilityCheck[];
}

/** What is known about a person, read live; null where it could not be found out. */
export interface EligibilityFacts {
	inServer: boolean;
	open: boolean;
	/** Another application of theirs is a draft or waiting, here, other than the one being judged. */
	otherActive: boolean;
	againAt: Date | null;
	level: number | null;
	joinedAt: Date | null;
	accountCreatedAt: Date;
	mfa: boolean | null;
}

const DAY = 86_400_000;

/** Every rule the server set, each checked on its own so the page can say which ones are met. */
export function judgeEligibility(facts: EligibilityFacts, rules: EligibilityRules, now: number): EligibilityResult {
	const checks: EligibilityCheck[] = [
		{ kind: "member", state: facts.inServer ? "pass" : "fail" },
		{ kind: "open", state: facts.open ? "pass" : "fail" },
		{ kind: "active", state: facts.otherActive ? "fail" : "pass" },
	];

	if (facts.againAt !== null && facts.againAt.getTime() > now) {
		checks.push({ kind: "cooldown", state: "fail", until: facts.againAt.toISOString() });
	}
	if (rules.minLevel !== null) {
		checks.push({
			kind: "level",
			state: facts.level === null ? "unknown" : facts.level >= rules.minLevel ? "pass" : "fail",
			need: rules.minLevel,
			have: facts.level,
		});
	}
	if (rules.minMemberDays !== null) {
		const have = facts.joinedAt === null ? null : Math.floor((now - facts.joinedAt.getTime()) / DAY);
		checks.push({
			kind: "memberDays",
			state: have === null ? "unknown" : have >= rules.minMemberDays ? "pass" : "fail",
			need: rules.minMemberDays,
			have,
		});
	}
	if (rules.minAccountDays !== null) {
		const have = Math.floor((now - facts.accountCreatedAt.getTime()) / DAY);
		checks.push({
			kind: "accountDays",
			state: have >= rules.minAccountDays ? "pass" : "fail",
			need: rules.minAccountDays,
			have,
		});
	}
	if (rules.minAge !== null) checks.push({ kind: "age", state: "confirm", need: rules.minAge });
	if (rules.requireMfa) {
		checks.push({ kind: "mfa", state: facts.mfa === null ? "unknown" : facts.mfa ? "pass" : "fail" });
	}

	return { eligible: checks.every((check) => check.state === "pass" || check.state === "confirm"), checks };
}

/* ─── Votes ──────────────────────────────────────────────────────────────────────────────────────────────────────── */

export interface VoteTally {
	reviewers: number;
	approve: number;
	reject: number;
	interview: number;
	abstain: number;
	/** Enough distinct reviewers have voted. */
	quorum: boolean;
	/** Where the votes point once the quorum is met; null while they do not point anywhere yet. */
	leaning: "accepted" | "rejected" | null;
}

/** One vote per reviewer is the store's job; this only counts what is there. */
export function tallyVotes(votes: readonly { vote: VoteChoice }[], rules: VotingRules): VoteTally {
	const of = (choice: VoteChoice) => votes.filter((vote) => vote.vote === choice).length;
	const approve = of("approve");
	const reject = of("reject");
	const quorum = votes.length >= rules.minReviewers;
	const approves = approve >= rules.approvals && approve > reject;
	const rejects = reject >= rules.rejections && reject > approve;

	return {
		reviewers: votes.length,
		approve,
		reject,
		interview: of("interview"),
		abstain: of("abstain"),
		quorum,
		leaning: !quorum ? null : approves ? "accepted" : rejects ? "rejected" : null,
	};
}

/** A decision that goes against the votes, or comes before they point anywhere, is an override and needs a reason. */
export function isOverride(status: "accepted" | "rejected", tally: VoteTally): boolean {
	return tally.leaning !== status;
}

/* ─── Availability ───────────────────────────────────────────────────────────────────────────────────────────────── */

/** Minutes east of UTC in `timeZone` at `at`, read through Intl so summer time is the zone's own. */
export function zoneOffsetMinutes(timeZone: string, at: Date): number {
	const parts = new Intl.DateTimeFormat("en-GB", {
		timeZone,
		hourCycle: "h23",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	}).formatToParts(at);
	const read = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
	const local = Date.UTC(read("year"), read("month") - 1, read("day"), read("hour") % 24, read("minute"));
	return Math.round((local - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

export interface ShiftedPeriod {
	day: Weekday;
	start: string;
	end: string;
}

function clock(minutes: number): string {
	const wrapped = ((minutes % 1_440) + 1_440) % 1_440;
	return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`;
}

/**
 * A week written in one zone, read in another, at the offsets the two have this week; a period that crosses midnight
 * in the reader's zone is split at it, so every period still sits inside one day.
 */
export function shiftAvailability(
	week: WeeklyAvailability,
	from: string,
	to: string,
	at: Date = new Date(),
): ShiftedPeriod[] {
	const shift = zoneOffsetMinutes(to, at) - zoneOffsetMinutes(from, at);
	const out: ShiftedPeriod[] = [];

	for (const day of WEEKDAYS) {
		for (const period of week[day].filter(isWholePeriod)) {
			const span = spanOf(day, period);
			let start = span.start + shift;
			const end = span.end + shift;
			while (start < end) {
				const dayIndex = Math.floor((((start % MINUTES_IN_WEEK) + MINUTES_IN_WEEK) % MINUTES_IN_WEEK) / MINUTES_IN_DAY);
				const dayEnd = start - (((start % MINUTES_IN_DAY) + MINUTES_IN_DAY) % MINUTES_IN_DAY) + MINUTES_IN_DAY;
				const stop = Math.min(end, dayEnd);
				out.push({
					day: WEEKDAYS[dayIndex] ?? "mon",
					start: clock(start),
					end: stop === dayEnd ? "24:00" : clock(stop),
				});
				start = stop;
			}
		}
	}

	return out.sort(
		(a, b) => WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day) || minutesOf(a.start) - minutesOf(b.start),
	);
}

/** Minutes from Monday 00:00, inside one week. */
export interface WeekSpan {
	start: number;
	end: number;
}

function joined(spans: readonly WeekSpan[]): WeekSpan[] {
	const out: WeekSpan[] = [];
	for (const span of [...spans].sort((a, b) => a.start - b.start)) {
		const last = out.at(-1);
		if (last !== undefined && span.start <= last.end) last.end = Math.max(last.end, span.end);
		else if (span.end > span.start) out.push({ ...span });
	}
	return out;
}

/** Every whole time in the week as joined spans, Sunday night's hours after midnight counted at Monday's start. */
export function weekSpans(week: WeeklyAvailability): WeekSpan[] {
	return joined(
		WEEKDAYS.flatMap((day) =>
			week[day].filter(isWholePeriod).flatMap((period) => {
				const { start, end } = spanOf(day, period);
				return end <= MINUTES_IN_WEEK
					? [{ start, end }]
					: [
							{ start, end: MINUTES_IN_WEEK },
							{ start: 0, end: end - MINUTES_IN_WEEK },
						];
			}),
		),
	);
}

export function sharedMinutes(one: readonly WeekSpan[], other: readonly WeekSpan[]): number {
	return one.reduce(
		(sum, a) =>
			sum + other.reduce((part, b) => part + Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start)), 0),
		0,
	);
}

export const minutesIn = (spans: readonly WeekSpan[]): number =>
	spans.reduce((sum, { start, end }) => sum + end - start, 0);

/** Spans written back as a stored week: each time belongs to the day it starts on and is never longer than a day. */
export function weekFromSpans(spans: readonly WeekSpan[]): WeeklyAvailability {
	const week: WeeklyAvailability = { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] };
	const held = joined(spans);
	const first = held[0];
	const last = held.at(-1);
	// Sunday night running into Monday is one time, unless that would swallow the whole week.
	if (
		first !== undefined &&
		last !== undefined &&
		first !== last &&
		first.start === 0 &&
		last.end === MINUTES_IN_WEEK
	) {
		held.shift();
		last.end += first.end;
	}

	for (const span of held) {
		let { start } = span;
		while (start < span.end) {
			const midnight = start - (start % MINUTES_IN_DAY) + MINUTES_IN_DAY;
			const end = span.end - start > MINUTES_IN_DAY ? midnight : span.end;
			const day = WEEKDAYS[Math.floor(start / MINUTES_IN_DAY) % 7] ?? "mon";
			week[day].push({ start: clock(start), end: clock(end) });
			start = end;
		}
	}
	return week;
}

export const EMPTY_WEEK: WeeklyAvailability = { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] };

/* ─── What the pages read ────────────────────────────────────────────────────────────────────────────────────────── */

export interface ApplyServer {
	id: string;
	name: string;
	iconUrl: string | null;
}

/** One of the reader's own applications; nothing staff wrote about it but the message meant for them. */
export interface OwnApplication {
	id: string;
	reference: string;
	status: ApplicationStatus;
	version: number;
	questions: ApplicantQuestion[];
	answers: Answers;
	timezone: string;
	ageConfirmed: boolean;
	createdAt: string;
	updatedAt: string;
	submittedAt: string | null;
	decidedAt: string | null;
	/** What staff chose to tell the applicant with an interview request or a decision. */
	message: string;
	/** When the next application may be sent, after a rejection. */
	againAt: string | null;
}

export interface ApplyForm {
	server: ApplyServer;
	enabled: boolean;
	open: boolean;
	panelTitle: string;
	panelDescription: string;
	questions: ApplicantQuestion[];
	version: number;
	/** How long a draft nobody touches is kept. */
	draftDays: number;
	minAge: number | null;
	eligibility: EligibilityResult;
	/** A draft or an application waiting for a decision. */
	current: OwnApplication | null;
	history: OwnApplication[];
}

export interface ReviewableServer extends ApplyServer {
	waiting: number;
}

/** What the reader may do in this server's inbox, worked out live from their roles. */
export interface ReviewerAccess {
	level: StaffLevel | null;
	/** Manage Server, the owner or a bot owner: every action and the settings. */
	manager: boolean;
	can: Record<ReviewAction, boolean>;
}

export interface ReviewStats {
	received: number;
	waiting: number;
	/** Waiting applications the reader has not voted on. */
	needYou: number;
	/** Waiting applications enough people have voted on to decide. */
	ready: number;
	accepted: number;
	rejected: number;
	/** Mean hours from sending to a decision, over what was decided; null with nothing decided. */
	averageHours: number | null;
}

export interface ApplicationSummary {
	id: string;
	reference: string;
	userId: string;
	username: string;
	avatarUrl: string | null;
	status: ApplicationStatus;
	submittedAt: string | null;
	decidedAt: string | null;
	tally: VoteTally;
	myVote: VoteChoice | null;
}

export interface ReviewInbox {
	server: ApplyServer;
	you: ReviewerAccess;
	stats: ReviewStats;
	applications: { items: ApplicationSummary[]; total: number; page: number; perPage: number };
}

export interface VoteRow {
	reviewerId: string;
	reviewerName: string;
	level: StaffLevel | "manager";
	vote: VoteChoice;
	comment: string;
	at: string;
	/** The votes this one replaced, oldest first, each with what was said at the time. */
	history: { vote: VoteChoice; comment: string; at: string }[];
}

export interface AssessmentRow {
	reviewerId: string;
	reviewerName: string;
	ratings: Record<string, Rating>;
	comment: string;
	at: string;
}

export interface NoteRow {
	id: string;
	authorId: string;
	authorName: string;
	text: string;
	at: string;
}

export interface ApplicationDetail extends ApplicationSummary {
	applicant: {
		inServer: boolean;
		accountCreatedAt: string;
		joinedAt: string | null;
		level: number | null;
	};
	eligibility: EligibilityResult;
	ageConfirmed: boolean;
	questions: ApplicationQuestion[];
	answers: Answers;
	timezone: string;
	score: KnowledgeScore | null;
	votes: VoteRow[];
	assessments: AssessmentRow[];
	notes: NoteRow[];
	interview: { byName: string; at: string; message: string } | null;
	decision: {
		status: "accepted" | "rejected" | "expired" | "withdrawn";
		byName: string | null;
		at: string;
		message: string;
		override: boolean;
		explanation: string;
	} | null;
	role: { state: "none" | "given" | "failed"; problem: string | null };
	rubric: Criterion[];
	cover: CoverHours | null;
	voting: VotingRules;
	/** Whether this server holds interviews, so a vote for one is only offered where it can be cast. */
	interviews: boolean;
	/** The waiting applications either side of this one in the list; null at an end. */
	previous: string | null;
	next: string | null;
	you: ReviewerAccess;
	/** The reader, so the page can find their own vote and assessment. */
	yourId: string;
}
