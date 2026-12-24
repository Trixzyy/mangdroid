import {
	type ApplicationDetail,
	type ApplicationQuestion,
	type ApplicationSettings,
	type ApplyForm,
	type DraftBody,
	DEFAULT_APPLICATION_CONFIG,
	DEFAULT_RUBRIC,
	DEFAULT_VOTING,
	EMPTY_WEEK,
	forApplicant,
	type OwnApplication,
	type ReviewableServer,
	type ReviewInbox,
} from "@testify/shared";

const GUILD = "900000000000000001";
const SERVER = { id: GUILD, name: "Testify HQ", iconUrl: null };

const blank = {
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
};

export const applicationQuestions: ApplicationQuestion[] = [
	{ ...blank, id: "why", type: "long", title: "Why do you want to join the moderation team?", minLength: 10 },
	{
		...blank,
		id: "doxx",
		type: "knowledge",
		title: "A member posts somebody’s home address. What is the right first step?",
		options: [
			{ id: "ignore", label: "Leave it unless somebody complains" },
			{ id: "delete", label: "Delete it at once and tell senior staff" },
		],
		correct: ["delete"],
		rubric: "Deleting first is the only right answer.",
	},
	{ ...blank, id: "available", type: "availability", title: "When are you usually around?", required: false },
	{ ...blank, id: "rules", type: "checkbox", title: "I have read the server’s rules." },
];

export const applicationSettings: ApplicationSettings = {
	...DEFAULT_APPLICATION_CONFIG,
	enabled: true,
	reviewChannelId: "400000000000000001",
	questions: applicationQuestions,
	canPostPanel: true,
	canPostReview: true,
	panelMessageUrl: null,
	applyUrl: `http://localhost:3000/apply/${GUILD}`,
	staffEnabled: true,
	levellingEnabled: true,
	waiting: 2,
	images: [],
};

export const applyForm: ApplyForm = {
	server: SERVER,
	enabled: true,
	open: true,
	panelTitle: "Moderator applications",
	panelDescription: "Help keep the server friendly.",
	questions: forApplicant(applicationQuestions),
	version: 3,
	draftDays: 14,
	minAge: 16,
	eligibility: {
		eligible: true,
		checks: [
			{ kind: "member", state: "pass" },
			{ kind: "open", state: "pass" },
			{ kind: "active", state: "pass" },
			{ kind: "age", state: "confirm", need: 16 },
		],
	},
	current: null,
	history: [],
};

export const savedDraft = (body: Partial<DraftBody> = {}): OwnApplication => ({
	id: "64b000000000000000000001",
	reference: "APP-1",
	status: "draft",
	version: applyForm.version,
	questions: applyForm.questions,
	answers: {},
	timezone: "Europe/London",
	ageConfirmed: false,
	createdAt: "2026-12-24T00:00:00.000Z",
	updatedAt: "2026-12-24T00:00:00.000Z",
	submittedAt: null,
	decidedAt: null,
	message: "",
	againAt: null,
	...body,
});

export const reviewableServers: ReviewableServer[] = [{ ...SERVER, waiting: 2 }];

const tally = { reviewers: 1, approve: 1, reject: 0, interview: 0, abstain: 0, quorum: false, leaning: null };

export const reviewInbox: ReviewInbox = {
	server: SERVER,
	you: {
		level: "moderator",
		manager: false,
		can: { view: true, vote: true, note: true, interview: false, decide: false },
	},
	stats: { received: 5, waiting: 2, needYou: 1, ready: 0, accepted: 2, rejected: 1, averageHours: 30 },
	applications: {
		items: [
			{
				id: "a".repeat(24),
				reference: "APP-7K2Q",
				userId: "100000000000000005",
				username: "hopeful",
				avatarUrl: null,
				status: "submitted",
				submittedAt: "2026-12-10T12:00:00.000Z",
				decidedAt: null,
				tally,
				myVote: null,
			},
		],
		total: 1,
		page: 1,
		perPage: 25,
	},
};

export const applicationDetail: ApplicationDetail = {
	...reviewInbox.applications.items[0]!,
	applicant: {
		inServer: true,
		accountCreatedAt: "2024-01-01T00:00:00.000Z",
		joinedAt: "2025-06-01T00:00:00.000Z",
		level: 12,
	},
	eligibility: applyForm.eligibility,
	ageConfirmed: true,
	questions: applicationQuestions,
	answers: {
		why: { text: "I want to help keep things calm." },
		doxx: { choices: ["delete"] },
		available: { availability: { ...EMPTY_WEEK, mon: [{ start: "18:00", end: "21:00" }] } },
		rules: { checked: true },
	},
	timezone: "Europe/London",
	score: { right: 1, total: 1 },
	votes: [
		{
			reviewerId: "100000000000000007",
			reviewerName: "senior-mod",
			level: "senior",
			vote: "approve",
			comment: "Calm in chat.",
			at: "2026-12-11T12:00:00.000Z",
			history: [{ vote: "abstain", comment: "Not seen enough of them yet.", at: "2026-12-10T18:00:00.000Z" }],
		},
	],
	assessments: [
		{
			reviewerId: "100000000000000007",
			reviewerName: "senior-mod",
			ratings: { rules: "good", communication: "excellent" },
			comment: "",
			at: "2026-12-11T12:01:00.000Z",
		},
	],
	notes: [
		{
			id: "note1",
			authorId: "100000000000000008",
			authorName: "night-mod",
			text: "They helped a new member settle in last week.",
			at: "2026-12-11T20:00:00.000Z",
		},
	],
	interview: null,
	decision: null,
	role: { state: "none", problem: null },
	rubric: [...DEFAULT_RUBRIC],
	cover: {
		week: { ...EMPTY_WEEK, mon: [{ start: "20:00", end: "23:00" }], sat: [{ start: "22:00", end: "02:00" }] },
		timezone: "Europe/London",
	},
	voting: DEFAULT_VOTING,
	interviews: true,
	previous: null,
	next: "b".repeat(24),
	you: reviewInbox.you,
	yourId: "100000000000000001",
};
