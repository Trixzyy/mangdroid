import {
	type ApplicationQuestion,
	answerProblems,
	DEFAULT_VOTING,
	decisionBody,
	draftBody,
	EMPTY_WEEK,
	forApplicant,
	isOverride,
	judgeEligibility,
	keptAnswers,
	NO_ELIGIBILITY,
	questionProblems,
	questionsBody,
	scoreKnowledge,
	shiftAvailability,
	submitBody,
	tallyVotes,
	voteBody,
	type WeeklyAvailability,
} from "@testify/shared";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 18, 12);

function question(overrides: Partial<ApplicationQuestion>): ApplicationQuestion {
	return {
		id: "q1",
		type: "short",
		title: "Why?",
		description: "",
		required: true,
		minLength: null,
		maxLength: null,
		options: [],
		correct: [],
		allowMany: false,
		imageId: null,
		rubric: "",
		expected: "",
		...overrides,
	};
}

const OPTIONS = [
	{ id: "a", label: "A" },
	{ id: "b", label: "B" },
];

describe("questionProblems", () => {
	/** Each row is a question a manager could build that would break the form or the marking. */
	it("names every way a question cannot be saved", () => {
		const rows: [Partial<ApplicationQuestion>, string[]][] = [
			[{ type: "single", options: [{ id: "a", label: "A" }] }, ["few_options"]],
			[{ type: "single", options: [OPTIONS[0]!, OPTIONS[0]!] }, ["duplicate_option"]],
			[{ type: "knowledge", options: OPTIONS }, ["no_answer"]],
			[{ type: "knowledge", options: OPTIONS, correct: ["z"] }, ["unknown_answer"]],
			[{ type: "knowledge", options: OPTIONS, correct: ["a", "b"] }, ["many_answers"]],
			[{ type: "single", options: OPTIONS, correct: ["a"] }, ["answers_not_knowledge"]],
			[{ type: "image_scenario" }, ["no_picture"]],
			[{ type: "long", minLength: 50, maxLength: 10 }, ["min_over_max"]],
			[{ type: "short", maxLength: 5_000 }, ["short_too_long"]],
			[{ type: "knowledge", options: OPTIONS, correct: ["a", "b"], allowMany: true }, []],
		];

		expect(rows.map(([overrides]) => questionProblems(question(overrides)))).toEqual(rows.map(([, want]) => want));
	});

	/** The schema refuses the save itself, so a request written by hand cannot store a broken question. */
	it("is enforced by the questions schema", () => {
		expect(questionsBody.safeParse({ questions: [question({ type: "image_scenario" })], version: 0 }).success).toBe(
			false,
		);
	});
});

describe("answerProblems", () => {
	const questions = [
		question({ id: "short", minLength: 10, maxLength: 20 }),
		question({ id: "pick", type: "single", options: OPTIONS }),
		question({ id: "agree", type: "checkbox" }),
		question({ id: "week", type: "availability", required: false }),
		question({ id: "info", type: "info" }),
	];

	/** A draft is saved half written, so only a send asks for what is missing. */
	it("lets a draft leave required answers out and refuses a send that does", () => {
		expect(answerProblems(questions, {}, false)).toEqual([]);
		expect(answerProblems(questions, {}, true).map((problem) => `${problem.questionId}:${problem.code}`)).toEqual([
			"short:required",
			"pick:required",
			"agree:must_confirm",
		]);
	});

	it("checks lengths, choices and overlapping times", () => {
		const problems = answerProblems(
			questions,
			{
				short: { text: "x".repeat(30) },
				pick: { choices: ["a", "b"] },
				agree: { checked: true },
				week: {
					availability: {
						...EMPTY_WEEK,
						mon: [
							{ start: "09:00", end: "12:00" },
							{ start: "11:00", end: "13:00" },
						],
					},
				},
			},
			true,
		);

		expect(problems).toEqual([
			{ questionId: "short", code: "too_long", limit: 20 },
			{ questionId: "pick", code: "one_choice" },
			{ questionId: "week", code: "overlap" },
		]);
		expect(answerProblems(questions, { pick: { choices: ["nope"] } }, false)).toEqual([
			{ questionId: "pick", code: "unknown_choice" },
		]);
	});
});

describe("availability that runs past midnight", () => {
	const questions = [question({ id: "week", type: "availability", required: false })];
	const problems = (week: Partial<WeeklyAvailability>, final = true) =>
		answerProblems(questions, { week: { availability: { ...EMPTY_WEEK, ...week } } }, final).map(({ code }) => code);

	/** `22:00–02:00` and `18:00–00:00` were refused by the server while the browser said nothing was wrong. */
	it("takes an end at or before the start as the next day's", () => {
		const availability = {
			...EMPTY_WEEK,
			fri: [{ start: "22:00", end: "02:00" }],
			sat: [{ start: "18:00", end: "00:00" }],
			sun: [{ start: "00:00", end: "00:00" }],
		};
		const body = { answers: { week: { availability } }, timezone: "Europe/London", ageConfirmed: true };

		expect(draftBody.safeParse(body).success).toBe(true);
		expect(submitBody.safeParse({ ...body, version: 1 }).success).toBe(true);
		expect(problems(availability)).toEqual([]);
	});

	it("finds an overlap with the next day, Sunday into Monday included", () => {
		const night = [{ start: "22:00", end: "02:00" }];

		expect(problems({ mon: night, tue: [{ start: "01:00", end: "03:00" }] })).toEqual(["overlap"]);
		expect(problems({ sun: night, mon: [{ start: "01:00", end: "03:00" }] })).toEqual(["overlap"]);
		expect(problems({ mon: [{ start: "20:00", end: "23:00" }, ...night] })).toEqual(["overlap"]);
		expect(problems({ sun: night, mon: [{ start: "02:00", end: "03:00" }] })).toEqual([]);
	});

	/** A draft is saved half written: a time still being typed must not stop the rest of it from being kept. */
	it("saves a draft with a cleared or an overlapping time, and refuses to send it", () => {
		const unfinished = { mon: [{ start: "18:00", end: "" }] };
		const clash = {
			mon: [
				{ start: "09:00", end: "12:00" },
				{ start: "11:00", end: "13:00" },
			],
		};
		const kept = keptAnswers(questions, {
			week: { availability: { ...EMPTY_WEEK, mon: [...unfinished.mon, { start: "09:00", end: "10:00" }] } },
		});

		expect([problems(unfinished, false), problems(unfinished)]).toEqual([[], ["unfinished_time"]]);
		expect([problems(clash, false), problems(clash)]).toEqual([[], ["overlap"]]);
		expect(kept["week"]?.availability?.mon).toEqual([{ start: "09:00", end: "10:00" }]);
		expect(draftBody.safeParse({ answers: kept, timezone: "UTC", ageConfirmed: false }).success).toBe(true);
	});
});

describe("keptAnswers and forApplicant", () => {
	/** Anything an applicant sends for a question that does not exist, or in another shape, is never stored. */
	it("keeps only answers to real questions, in the shape each takes", () => {
		const questions = [question({ id: "pick", type: "multiple", options: OPTIONS }), question({ id: "text" })];
		const sent = {
			pick: { choices: ["a", "a"], text: "smuggled" },
			text: { text: "hello", checked: true },
			stray: { text: "nope" },
			["__proto__"]: { text: "nope" },
		};

		expect(keptAnswers(questions, sent)).toEqual({ pick: { choices: ["a"] }, text: { text: "hello" } });
	});

	/** The right answers and the staff guidance are what an applicant must never be sent. */
	it("strips the right answers and the staff guidance", () => {
		const shown = forApplicant([
			question({ type: "knowledge", options: OPTIONS, correct: ["a"], rubric: "secret", expected: "secret" }),
		]);

		expect(JSON.stringify(shown)).not.toContain("secret");
		expect(shown[0]).not.toHaveProperty("correct");
	});
});

describe("scoreKnowledge", () => {
	it("marks knowledge checks only, and needs every right option and no wrong one", () => {
		const questions = [
			question({ id: "one", type: "knowledge", options: OPTIONS, correct: ["a"] }),
			question({ id: "two", type: "knowledge", options: OPTIONS, correct: ["a", "b"], allowMany: true }),
			question({ id: "text" }),
		];

		expect(scoreKnowledge(questions, { one: { choices: ["a"] }, two: { choices: ["a"] } })).toEqual({
			right: 1,
			total: 2,
		});
		expect(scoreKnowledge([question({})], {})).toBeNull();
	});
});

describe("judgeEligibility", () => {
	const facts = {
		inServer: true,
		open: true,
		otherActive: false,
		againAt: null,
		level: 3,
		joinedAt: new Date(NOW - 10 * DAY),
		accountCreatedAt: new Date(NOW - 100 * DAY),
		mfa: true,
	};

	it("checks each rule the server set and only those", () => {
		const result = judgeEligibility(
			facts,
			{ minLevel: 5, minMemberDays: 7, minAccountDays: 365, minAge: 16, requireMfa: true },
			NOW,
		);

		expect(result.eligible).toBe(false);
		expect(result.checks.map((check) => `${check.kind}:${check.state}`)).toEqual([
			"member:pass",
			"open:pass",
			"active:pass",
			"level:fail",
			"memberDays:pass",
			"accountDays:fail",
			"age:confirm",
			"mfa:pass",
		]);
		expect(judgeEligibility(facts, NO_ELIGIBILITY, NOW).eligible).toBe(true);
	});

	/** Discord not saying whether two-factor is on is not the applicant's failure, and must not refuse them. */
	it("reads an unknown answer as unknown, never as a failure", () => {
		const result = judgeEligibility({ ...facts, mfa: null }, { ...NO_ELIGIBILITY, requireMfa: true }, NOW);

		expect(result.checks.at(-1)).toEqual({ kind: "mfa", state: "unknown" });
		expect(result.eligible).toBe(false);
	});

	it("holds somebody back while their wait after a rejection runs", () => {
		const againAt = new Date(NOW + DAY);

		expect(judgeEligibility({ ...facts, againAt }, NO_ELIGIBILITY, NOW).checks).toContainEqual({
			kind: "cooldown",
			state: "fail",
			until: againAt.toISOString(),
		});
		expect(judgeEligibility({ ...facts, againAt: new Date(NOW - DAY) }, NO_ELIGIBILITY, NOW).eligible).toBe(true);
	});
});

describe("tallyVotes", () => {
	const vote = (choice: "approve" | "reject" | "interview" | "abstain") => ({ vote: choice });

	/** With the defaults, two reviewers must vote and agree before a decision can follow them. */
	it("needs the quorum and a clear lead before it leans", () => {
		expect(tallyVotes([vote("approve")], DEFAULT_VOTING).leaning).toBeNull();
		expect(tallyVotes([vote("approve"), vote("approve")], DEFAULT_VOTING).leaning).toBe("accepted");
		expect(tallyVotes([vote("reject"), vote("reject"), vote("approve")], DEFAULT_VOTING).leaning).toBe("rejected");
		expect(tallyVotes([vote("approve"), vote("reject")], DEFAULT_VOTING)).toMatchObject({
			quorum: true,
			leaning: null,
		});
	});

	it("calls any decision the votes do not point to an override", () => {
		const tally = tallyVotes([vote("approve"), vote("approve")], DEFAULT_VOTING);

		expect([isOverride("accepted", tally), isOverride("rejected", tally)]).toEqual([false, true]);
	});
});

describe("shiftAvailability", () => {
	/** London is UTC in December and Tokyo nine hours ahead, so a late evening runs into the next day. */
	it("moves a week into the reader's zone and splits a period at midnight", () => {
		const week = { ...EMPTY_WEEK, mon: [{ start: "20:00", end: "23:00" }] };

		expect(shiftAvailability(week, "Europe/London", "Asia/Tokyo", new Date(NOW))).toEqual([
			{ day: "tue", start: "05:00", end: "08:00" },
		]);
		expect(
			shiftAvailability(
				{ ...EMPTY_WEEK, sun: [{ start: "10:00", end: "18:00" }] },
				"Asia/Tokyo",
				"Europe/London",
				new Date(NOW),
			),
		).toEqual([{ day: "sun", start: "01:00", end: "09:00" }]);
		expect(
			shiftAvailability(
				{ ...EMPTY_WEEK, sun: [{ start: "20:00", end: "23:00" }] },
				"Europe/London",
				"Asia/Tokyo",
				new Date(NOW),
			),
		).toEqual([{ day: "mon", start: "05:00", end: "08:00" }]);
		expect(
			shiftAvailability(
				{ ...EMPTY_WEEK, mon: [{ start: "12:00", end: "18:00" }] },
				"Europe/London",
				"Asia/Tokyo",
				new Date(NOW),
			),
		).toEqual([
			{ day: "mon", start: "21:00", end: "24:00" },
			{ day: "tue", start: "00:00", end: "03:00" },
		]);
	});
});

describe("shiftAvailability past midnight", () => {
	it("carries a night into the next day, Sunday's into Monday", () => {
		const night = [{ start: "22:00", end: "02:00" }];
		const shifted = (week: Partial<WeeklyAvailability>, to: string) =>
			shiftAvailability({ ...EMPTY_WEEK, ...week }, "Europe/London", to, new Date(NOW));

		expect(shifted({ sun: night }, "Europe/London")).toEqual([
			{ day: "mon", start: "00:00", end: "02:00" },
			{ day: "sun", start: "22:00", end: "24:00" },
		]);
		expect(shifted({ fri: night }, "Asia/Tokyo")).toEqual([{ day: "sat", start: "07:00", end: "11:00" }]);
		expect(shifted({ wed: [{ start: "18:00", end: "00:00" }] }, "Europe/London")).toEqual([
			{ day: "wed", start: "18:00", end: "24:00" },
		]);
	});

	it("leaves a time still being typed out", () => {
		const week = { ...EMPTY_WEEK, mon: [{ start: "", end: "10:00" }] };

		expect(shiftAvailability(week, "UTC", "UTC", new Date(NOW))).toEqual([]);
	});
});

describe("request bodies", () => {
	/** An application id and a guild id never come from the body; these schemas take neither. */
	it("refuse keys they do not declare", () => {
		expect(voteBody.safeParse({ vote: "approve", comment: "", guildId: "1" }).success).toBe(false);
		expect(submitBody.safeParse({ answers: {}, timezone: "Europe/London", version: 0, guildId: "1" }).success).toBe(
			false,
		);
	});

	/** A rejection always tells the applicant something, and going against the votes always tells staff why. */
	it("asks a rejection for a message and an override for an explanation", () => {
		const decision = { status: "accepted", message: "", override: false, explanation: "" };

		expect([
			decisionBody.safeParse(decision).success,
			decisionBody.safeParse({ ...decision, status: "rejected" }).success,
			decisionBody.safeParse({ ...decision, override: true }).success,
			decisionBody.safeParse({ ...decision, override: true, explanation: "They interviewed well." }).success,
			decisionBody.safeParse({ ...decision, status: "pending" }).success,
		]).toEqual([true, false, false, true, false]);
	});
});
