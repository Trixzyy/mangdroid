import { model, Schema } from "mongoose";
import {
	type Answers,
	APPLICATION_STATUSES,
	type ApplicationQuestion,
	type ApplicationStatus,
	type CoverHours,
	type Criterion,
	type EligibilityResult,
	type EligibilityRules,
	type Rating,
	type ReviewLevels,
	type StaffLevel,
	type VoteChoice,
	type VotingRules,
} from "@testify/shared";

/** A server's moderation applications: how it takes them, the questions, and every application it was sent. */
export interface ApplicationSettingsRecord {
	guildId: string;
	enabled: boolean;
	closed: boolean;
	panelChannelId: string | null;
	panelMessageId: string | null;
	reviewChannelId: string | null;
	panelTitle: string;
	panelDescription: string;
	buttonLabel: string;
	pendingRoleId: string | null;
	acceptedRoleId: string | null;
	cooldownDays: number;
	expiryDays: number;
	draftDays: number;
	retentionDays: number;
	notifyApplicant: boolean;
	interviews: boolean;
	acceptMessage: string;
	rejectMessage: string;
	eligibility: EligibilityRules;
	voting: VotingRules;
	levels: ReviewLevels;
	rubric: Criterion[];
	/** The hours the team wants covered; absent on a record saved before it could be set. */
	cover?: CoverHours | null;
	/** Read through the shared schema on every read, so a hand-edited record cannot reach a page as it is. */
	questions: ApplicationQuestion[];
	version: number;
	updatedBy: string | null;
	createdAt: Date;
	updatedAt: Date;
}

const settingsSchema = new Schema<ApplicationSettingsRecord>(
	{
		guildId: { type: String, required: true, unique: true },
		enabled: { type: Boolean, required: true, default: false },
		closed: { type: Boolean, required: true, default: false },
		panelChannelId: { type: String, default: null },
		panelMessageId: { type: String, default: null },
		reviewChannelId: { type: String, default: null },
		panelTitle: { type: String },
		panelDescription: { type: String },
		buttonLabel: { type: String },
		pendingRoleId: { type: String, default: null },
		acceptedRoleId: { type: String, default: null },
		cooldownDays: { type: Number },
		expiryDays: { type: Number },
		draftDays: { type: Number },
		retentionDays: { type: Number },
		notifyApplicant: { type: Boolean },
		interviews: { type: Boolean },
		acceptMessage: { type: String },
		rejectMessage: { type: String },
		eligibility: { type: Schema.Types.Mixed },
		voting: { type: Schema.Types.Mixed },
		levels: { type: Schema.Types.Mixed },
		rubric: { type: Schema.Types.Mixed },
		cover: { type: Schema.Types.Mixed, default: null },
		questions: { type: Schema.Types.Mixed },
		version: { type: Number, required: true, default: 0 },
		updatedBy: { type: String, default: null },
	},
	{ timestamps: true, minimize: false },
);

export const ApplicationSettingsConfig = model<ApplicationSettingsRecord>("applicationsettings", settingsSchema);

export interface VoteRecord {
	reviewerId: string;
	reviewerName: string;
	level: StaffLevel | "manager";
	vote: VoteChoice;
	comment: string;
	at: Date;
	/** A vote replaced before comments were kept with them has none. */
	history: { vote: VoteChoice; comment?: string; at: Date }[];
}

export interface AssessmentRecord {
	reviewerId: string;
	reviewerName: string;
	ratings: Record<string, Rating>;
	comment: string;
	at: Date;
}

export interface NoteRecord {
	noteId: string;
	authorId: string;
	authorName: string;
	text: string;
	at: Date;
}

export interface ApplicationRecord {
	guildId: string;
	userId: string;
	/** Kept, since somebody who left can no longer be looked up as a member. */
	username: string;
	avatar: string | null;
	/** A short code the applicant and staff can quote to each other. */
	reference: string;
	status: ApplicationStatus;
	/** True while it is a draft or waiting on staff; one per person per server, which a unique index decides. */
	active: boolean;
	version: number;
	/** The questions as they were sent, so editing the form later never changes what reviewers read. */
	questions: ApplicationQuestion[];
	answers: Answers;
	timezone: string;
	ageConfirmed: boolean;
	eligibility: EligibilityResult | null;
	submittedAt: Date | null;
	/** When a waiting application expires if nobody decides it. */
	reviewBy: Date | null;
	votes: VoteRecord[];
	assessments: AssessmentRecord[];
	notes: NoteRecord[];
	interview: { requestedBy: string; requestedByName: string; at: Date; message: string } | null;
	decidedBy: string | null;
	decidedByName: string | null;
	decidedAt: Date | null;
	/** What the applicant was told with an interview request or a decision. */
	message: string;
	override: boolean;
	explanation: string;
	againAt: Date | null;
	roleState: "none" | "given" | "failed";
	roleProblem: string | null;
	retentionDays: number;
	reviewMessageId: string | null;
	/** A draft goes once it has been left alone this long; a finished application once it has been kept this long. */
	expiresAt: Date | null;
	createdAt: Date;
	updatedAt: Date;
}

const voteSchema = new Schema<VoteRecord>(
	{
		reviewerId: { type: String, required: true },
		reviewerName: { type: String, required: true },
		level: { type: String, required: true },
		vote: { type: String, required: true },
		comment: { type: String, default: "" },
		at: { type: Date, required: true },
		history: { type: [{ vote: String, comment: String, at: Date, _id: false }], default: [] },
	},
	{ _id: false },
);

const assessmentSchema = new Schema<AssessmentRecord>(
	{
		reviewerId: { type: String, required: true },
		reviewerName: { type: String, required: true },
		ratings: { type: Schema.Types.Mixed, default: {} },
		comment: { type: String, default: "" },
		at: { type: Date, required: true },
	},
	{ _id: false, minimize: false },
);

const noteSchema = new Schema<NoteRecord>(
	{
		noteId: { type: String, required: true },
		authorId: { type: String, required: true },
		authorName: { type: String, required: true },
		text: { type: String, required: true },
		at: { type: Date, required: true },
	},
	{ _id: false },
);

const interviewSchema = new Schema(
	{
		requestedBy: { type: String, required: true },
		requestedByName: { type: String, required: true },
		at: { type: Date, required: true },
		message: { type: String, default: "" },
	},
	{ _id: false },
);

const applicationSchema = new Schema<ApplicationRecord>(
	{
		guildId: { type: String, required: true },
		userId: { type: String, required: true },
		username: { type: String, required: true },
		avatar: { type: String, default: null },
		reference: { type: String, required: true },
		status: { type: String, enum: APPLICATION_STATUSES, required: true, default: "draft" },
		active: { type: Boolean, required: true, default: true },
		version: { type: Number, required: true, default: 0 },
		questions: { type: Schema.Types.Mixed, default: () => [] },
		answers: { type: Schema.Types.Mixed, default: {} },
		timezone: { type: String, default: "UTC" },
		ageConfirmed: { type: Boolean, default: false },
		eligibility: { type: Schema.Types.Mixed, default: null },
		submittedAt: { type: Date, default: null },
		reviewBy: { type: Date, default: null },
		votes: { type: [voteSchema], default: [] },
		assessments: { type: [assessmentSchema], default: [] },
		notes: { type: [noteSchema], default: [] },
		interview: { type: interviewSchema, default: null },
		decidedBy: { type: String, default: null },
		decidedByName: { type: String, default: null },
		decidedAt: { type: Date, default: null },
		message: { type: String, default: "" },
		override: { type: Boolean, default: false },
		explanation: { type: String, default: "" },
		againAt: { type: Date, default: null },
		roleState: { type: String, enum: ["none", "given", "failed"], default: "none" },
		roleProblem: { type: String, default: null },
		retentionDays: { type: Number, required: true },
		reviewMessageId: { type: String, default: null },
		expiresAt: { type: Date, default: null },
	},
	{ timestamps: true, minimize: false },
);

// One draft or waiting application per person per server, so two sent at once cannot both land.
applicationSchema.index({ guildId: 1, userId: 1 }, { unique: true, partialFilterExpression: { active: true } });
applicationSchema.index({ guildId: 1, reference: 1 }, { unique: true });
applicationSchema.index({ guildId: 1, status: 1, submittedAt: -1 });
applicationSchema.index({ userId: 1, createdAt: -1 });
applicationSchema.index({ status: 1, reviewBy: 1 });
applicationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Application = model<ApplicationRecord>("applications", applicationSchema);

/** A set of questions a server saved to start from again. */
export interface ApplicationTemplateRecord {
	guildId: string;
	name: string;
	questions: ApplicationQuestion[];
	createdBy: string | null;
	createdAt: Date;
	updatedAt: Date;
}

const templateSchema = new Schema<ApplicationTemplateRecord>(
	{
		guildId: { type: String, required: true },
		name: { type: String, required: true },
		questions: { type: Schema.Types.Mixed, default: () => [] },
		createdBy: { type: String, default: null },
	},
	{ timestamps: true },
);

templateSchema.index({ guildId: 1, createdAt: -1 });

export const ApplicationTemplate = model<ApplicationTemplateRecord>("applicationtemplates", templateSchema);

/** A scenario picture, checked to be a picture before it was kept; served only to members of its server. */
export interface ApplicationImageRecord {
	guildId: string;
	contentType: string;
	bytes: number;
	width: number;
	height: number;
	sha256: string;
	data: Buffer;
	uploadedBy: string | null;
	createdAt: Date;
	updatedAt: Date;
}

const imageSchema = new Schema<ApplicationImageRecord>(
	{
		guildId: { type: String, required: true },
		contentType: { type: String, required: true },
		bytes: { type: Number, required: true },
		width: { type: Number, required: true },
		height: { type: Number, required: true },
		sha256: { type: String, required: true },
		data: { type: Buffer, required: true },
		uploadedBy: { type: String, default: null },
	},
	{ timestamps: true },
);

imageSchema.index({ guildId: 1, sha256: 1 }, { unique: true });

export const ApplicationImage = model<ApplicationImageRecord>("applicationimages", imageSchema);
