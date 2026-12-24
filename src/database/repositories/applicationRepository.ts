import { randomBytes, randomInt } from "node:crypto";
import { type Types } from "mongoose";
import { DAY_MS } from "@config/constants";
import { isDuplicateKey } from "@database/duplicateKey.util";
import {
	Application,
	ApplicationImage,
	type ApplicationImageRecord,
	type ApplicationRecord,
	ApplicationSettingsConfig,
	type ApplicationSettingsRecord,
	ApplicationTemplate,
	type ApplicationTemplateRecord,
	type AssessmentRecord,
	type NoteRecord,
	type VoteRecord,
} from "@database/models/application.schema";
import { recordIn } from "@database/recordFilter.util";
import { type ApplicationQuestion, type ApplicationStatus, type ReviewFilter, UNDER_REVIEW } from "@testify/shared";

export type StoredApplicationConfig = Omit<ApplicationSettingsRecord, "createdAt" | "updatedAt" | "updatedBy">;

export type StoredApplication = Omit<ApplicationRecord, "expiresAt"> & { id: string };

type Lean = ApplicationRecord & { _id: Types.ObjectId };

function toApplication(row: Lean): StoredApplication {
	const { _id, expiresAt: _expires, ...rest } = row;
	return { ...rest, id: _id.toString() };
}

/* ─── Settings ─────────────────────────────────────────────────────────────────────────────────────────────────── */

export async function getApplicationConfig(guildId: string): Promise<StoredApplicationConfig | null> {
	return ApplicationSettingsConfig.findOne({ guildId })
		.select("-_id -__v -createdAt -updatedAt -updatedBy")
		.lean<StoredApplicationConfig>()
		.exec();
}

export async function saveApplicationConfig(
	guildId: string,
	changes: Partial<Omit<StoredApplicationConfig, "guildId" | "questions" | "version">>,
	updatedBy: string | null,
): Promise<void> {
	await ApplicationSettingsConfig.updateOne(
		{ guildId },
		{ $set: { ...changes, updatedBy } },
		{ upsert: true, setDefaultsOnInsert: true },
	).exec();
}

/** Only over the version the editor started from, so two people editing the form cannot silently undo each other. */
export async function saveQuestions(
	guildId: string,
	questions: ApplicationQuestion[],
	expectedVersion: number,
	updatedBy: string | null,
): Promise<number | null> {
	try {
		const row = await ApplicationSettingsConfig.findOneAndUpdate(
			{ guildId, version: expectedVersion },
			{ $set: { questions, updatedBy }, $inc: { version: 1 } },
			{ returnDocument: "after", upsert: expectedVersion === 0, setDefaultsOnInsert: true },
		)
			.select("version")
			.lean<{ version: number }>()
			.exec();
		return row?.version ?? null;
	} catch (error) {
		// A record already there at another version meets the unique guild index instead of a second copy.
		if (isDuplicateKey(error)) return null;
		throw error;
	}
}

export async function setPanelMessage(guildId: string, messageId: string | null): Promise<void> {
	await ApplicationSettingsConfig.updateOne({ guildId }, { $set: { panelMessageId: messageId } }).exec();
}

/** The servers taking applications at all, which is the only place a reviewer's servers are looked for. */
export async function applicationGuildIds(): Promise<string[]> {
	const rows = await ApplicationSettingsConfig.find({ enabled: true })
		.select("guildId")
		.lean<{ guildId: string }[]>()
		.exec();
	return rows.map((row) => row.guildId);
}

/* ─── Applications ─────────────────────────────────────────────────────────────────────────────────────────────── */

/** Easy to read aloud: no 0 and O, no 1 and I. */
const REFERENCE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newReference(): string {
	return Array.from({ length: 6 }, () => REFERENCE_LETTERS[randomInt(REFERENCE_LETTERS.length)]).join("");
}

export async function findActiveApplication(guildId: string, userId: string): Promise<StoredApplication | null> {
	const row = await Application.findOne({ guildId, userId, active: true }).lean<Lean>().exec();
	return row === null ? null : toApplication(row);
}

/** This person's applications to this server that are finished, newest first. */
export async function pastApplications(guildId: string, userId: string, limit = 20): Promise<StoredApplication[]> {
	const rows = await Application.find({ guildId, userId, active: false })
		.sort({ createdAt: -1 })
		.limit(limit)
		.lean<Lean[]>()
		.exec();
	return rows.map(toApplication);
}

/** When this person may next apply here after a rejection; null when nothing holds them back. */
export async function rejectedUntil(guildId: string, userId: string, now: Date): Promise<Date | null> {
	const row = await Application.findOne({ guildId, userId, status: "rejected", againAt: { $gt: now } })
		.sort({ againAt: -1 })
		.select("againAt")
		.lean<{ againAt: Date | null }>()
		.exec();
	return row?.againAt ?? null;
}

interface DraftFields {
	guildId: string;
	userId: string;
	username: string;
	avatar: string | null;
	version: number;
	answers: ApplicationRecord["answers"];
	timezone: string;
	ageConfirmed: boolean;
	retentionDays: number;
	expiresAt: Date;
}

export type DraftSaved = { kind: "saved"; application: StoredApplication } | { kind: "waiting" };

/**
 * Saves the person's one draft here, starting it if there is none; an application already sent is never turned back
 * into a draft, and two first saves at once meet the unique index rather than making two.
 */
export async function saveDraft(fields: DraftFields): Promise<DraftSaved> {
	const update = {
		username: fields.username,
		avatar: fields.avatar,
		version: fields.version,
		answers: fields.answers,
		timezone: fields.timezone,
		ageConfirmed: fields.ageConfirmed,
		expiresAt: fields.expiresAt,
	};

	const existing = await Application.findOneAndUpdate(
		{ guildId: fields.guildId, userId: fields.userId, active: true, status: "draft" },
		{ $set: update },
		{ returnDocument: "after" },
	)
		.lean<Lean>()
		.exec();
	if (existing !== null) return { kind: "saved", application: toApplication(existing) };

	for (let attempt = 0; attempt < 3; attempt += 1) {
		try {
			const doc = await Application.create({
				...update,
				guildId: fields.guildId,
				userId: fields.userId,
				reference: newReference(),
				status: "draft",
				active: true,
				retentionDays: fields.retentionDays,
			});
			return { kind: "saved", application: toApplication(doc.toObject<Lean>()) };
		} catch (error) {
			if (!isDuplicateKey(error)) throw error;
			// Either this person's application landed meanwhile, or another one's reference was drawn and it tries again.
			const active = await findActiveApplication(fields.guildId, fields.userId);
			if (active?.status === "draft") return saveDraft(fields);
			if (active !== null) return { kind: "waiting" };
		}
	}
	throw new Error("Could not draw an application reference that is free.");
}

/** Turns the draft into a sent application in one update, so a double press sends it once. */
export async function submitDraft(
	guildId: string,
	userId: string,
	sent: Pick<ApplicationRecord, "questions" | "answers" | "version" | "eligibility" | "timezone" | "ageConfirmed"> & {
		at: Date;
		reviewBy: Date;
		retentionDays: number;
	},
): Promise<StoredApplication | null> {
	const row = await Application.findOneAndUpdate(
		{ guildId, userId, active: true, status: "draft" },
		{
			$set: {
				status: "submitted",
				questions: sent.questions,
				answers: sent.answers,
				version: sent.version,
				eligibility: sent.eligibility,
				timezone: sent.timezone,
				ageConfirmed: sent.ageConfirmed,
				submittedAt: sent.at,
				reviewBy: sent.reviewBy,
				retentionDays: sent.retentionDays,
				expiresAt: null,
			},
		},
		{ returnDocument: "after" },
	)
		.lean<Lean>()
		.exec();
	return row === null ? null : toApplication(row);
}

/** Undoes a send whose staff post failed in a way that means nobody would ever see it. */
export async function backToDraft(guildId: string, id: string, expiresAt: Date): Promise<void> {
	const filter = recordIn(guildId, id);
	if (filter === null) return;
	await Application.updateOne(
		{ ...filter, status: "submitted" },
		{ $set: { status: "draft", submittedAt: null, reviewBy: null, expiresAt } },
	).exec();
}

/** A draft is simply deleted; a sent application is kept as withdrawn for the server's retention. */
export async function withdrawApplication(
	guildId: string,
	userId: string,
	now: Date,
): Promise<StoredApplication | "deleted" | null> {
	const draft = await Application.findOneAndDelete({ guildId, userId, active: true, status: "draft" })
		.lean<Lean>()
		.exec();
	if (draft !== null) return "deleted";

	const active = await findActiveApplication(guildId, userId);
	if (active === null) return null;
	const row = await Application.findOneAndUpdate(
		{ guildId, userId, active: true, status: { $in: UNDER_REVIEW } },
		{
			$set: {
				status: "withdrawn",
				active: false,
				decidedAt: now,
				expiresAt: new Date(now.getTime() + active.retentionDays * DAY_MS),
			},
		},
		{ returnDocument: "after" },
	)
		.lean<Lean>()
		.exec();
	return row === null ? null : toApplication(row);
}

export async function findApplication(guildId: string, id: string): Promise<StoredApplication | null> {
	const filter = recordIn(guildId, id);
	if (filter === null) return null;
	const row = await Application.findOne({ ...filter, status: { $ne: "draft" } })
		.lean<Lean>()
		.exec();
	return row === null ? null : toApplication(row);
}

function filterFor(guildId: string, status: ReviewFilter, without: string | null): Record<string, unknown> {
	const statuses: ApplicationStatus[] | { $ne: ApplicationStatus } =
		status === "waiting" ? [...UNDER_REVIEW] : status === "all" ? { $ne: "draft" } : [status];
	return {
		guildId,
		status: Array.isArray(statuses) ? { $in: statuses } : statuses,
		...(without === null ? {} : { userId: { $ne: without } }),
	};
}

/** Never the reader's own application, which they must not review or read the staff side of. */
export async function listApplications(
	guildId: string,
	status: ReviewFilter,
	page: { skip: number; limit: number },
	without: string | null,
): Promise<{ items: StoredApplication[]; total: number }> {
	const filter = filterFor(guildId, status, without);
	const [rows, total] = await Promise.all([
		Application.find(filter)
			.sort({ submittedAt: -1 })
			.skip(page.skip)
			.limit(page.limit)
			.select("-answers -questions -notes -assessments -eligibility")
			.lean<Lean[]>()
			.exec(),
		Application.countDocuments(filter).exec(),
	]);
	return { items: rows.map(toApplication), total };
}

export interface StoredStats {
	byStatus: Partial<Record<ApplicationStatus, number>>;
	/** The votes on each waiting application. */
	waiting: { votes: VoteRecord[] }[];
	decided: { count: number; hours: number };
}

export async function applicationStats(guildId: string, without: string | null): Promise<StoredStats> {
	const base = { guildId, status: { $ne: "draft" }, ...(without === null ? {} : { userId: { $ne: without } }) };
	const [counts, waiting, timing] = await Promise.all([
		Application.aggregate<{ _id: ApplicationStatus; count: number }>([
			{ $match: base },
			{ $group: { _id: "$status", count: { $sum: 1 } } },
		]).exec(),
		Application.find({ ...base, status: { $in: UNDER_REVIEW } })
			.select("votes")
			.lean<{ votes: VoteRecord[] }[]>()
			.exec(),
		Application.aggregate<{ count: number; ms: number }>([
			{
				$match: {
					...base,
					status: { $in: ["accepted", "rejected"] },
					submittedAt: { $ne: null },
					decidedAt: { $ne: null },
				},
			},
			{ $group: { _id: null, count: { $sum: 1 }, ms: { $sum: { $subtract: ["$decidedAt", "$submittedAt"] } } } },
		]).exec(),
	]);
	const byStatus: Partial<Record<ApplicationStatus, number>> = {};
	for (const row of counts) byStatus[row._id] = row.count;
	const decided = timing[0];
	return {
		byStatus,
		waiting,
		decided: { count: decided?.count ?? 0, hours: decided === undefined ? 0 : decided.ms / 3_600_000 },
	};
}

/** `without` is the reader, whose own application is never theirs to review and so never counted for them. */
export async function countWaiting(guildId: string, without: string | null = null): Promise<number> {
	return Application.countDocuments(filterFor(guildId, "waiting", without)).exec();
}

/** Every waiting application's id in the order the list shows them, for stepping from one to the next. */
export async function waitingOrder(guildId: string, without: string): Promise<{ id: string; submittedAt: Date }[]> {
	const rows = await Application.find(filterFor(guildId, "waiting", without))
		.sort({ submittedAt: -1 })
		.select("submittedAt")
		.lean<{ _id: Types.ObjectId; submittedAt: Date | null }[]>()
		.exec();
	return rows.flatMap(({ _id, submittedAt }) => (submittedAt === null ? [] : [{ id: _id.toString(), submittedAt }]));
}

const reviewable = (guildId: string, id: string) => {
	const filter = recordIn(guildId, id);
	return filter === null ? null : { ...filter, active: true, status: { $in: UNDER_REVIEW } };
};

export type VoteCast = "cast" | "changed" | "unchanged" | "locked" | "gone";

/**
 * A reviewer's first vote is pushed only while they have none, so two presses cannot count twice; a change is matched
 * on the vote it replaces, so the history records what really came before.
 */
export async function castVote(
	guildId: string,
	id: string,
	vote: Omit<VoteRecord, "history">,
	mayChange: boolean,
): Promise<VoteCast> {
	const filter = reviewable(guildId, id);
	if (filter === null) return "gone";

	const pushed = await Application.updateOne(
		{ ...filter, userId: { $ne: vote.reviewerId }, "votes.reviewerId": { $ne: vote.reviewerId } },
		[
			{
				$set: {
					votes: { $concatArrays: ["$votes", [{ $literal: { ...vote, history: [] } }]] },
					// An interview stays an interview; anything else waiting is now being reviewed.
					status: { $cond: [{ $eq: ["$status", "interview"] }, "interview", "reviewing"] },
				},
			},
		],
		{ updatePipeline: true },
	).exec();
	if (pushed.modifiedCount === 1) return "cast";

	const current = await Application.findOne(filter).select("votes userId").lean<Lean>().exec();
	if (current === null || current.userId === vote.reviewerId) return "gone";
	const mine = current.votes.find((existing) => existing.reviewerId === vote.reviewerId);
	if (mine === undefined) return "gone";
	if (mine.vote === vote.vote && mine.comment === vote.comment) return "unchanged";
	if (!mayChange) return "locked";

	const changed = await Application.updateOne(
		{ ...filter, votes: { $elemMatch: { reviewerId: vote.reviewerId, vote: mine.vote, at: mine.at } } },
		{
			$set: {
				"votes.$.vote": vote.vote,
				"votes.$.comment": vote.comment,
				"votes.$.at": vote.at,
				"votes.$.level": vote.level,
				"votes.$.reviewerName": vote.reviewerName,
			},
			$push: { "votes.$.history": { vote: mine.vote, comment: mine.comment, at: mine.at } },
		},
	).exec();
	return changed.modifiedCount === 1 ? "changed" : "gone";
}

export type AssessmentSaved = "saved" | "locked" | "gone";

export async function saveAssessment(
	guildId: string,
	id: string,
	assessment: AssessmentRecord,
	mayChange: boolean,
): Promise<AssessmentSaved> {
	const filter = reviewable(guildId, id);
	if (filter === null) return "gone";

	const pushed = await Application.updateOne(
		{ ...filter, userId: { $ne: assessment.reviewerId }, "assessments.reviewerId": { $ne: assessment.reviewerId } },
		{ $push: { assessments: assessment } },
	).exec();
	if (pushed.modifiedCount === 1) return "saved";
	if (!mayChange) {
		const exists = await Application.exists({ ...filter, "assessments.reviewerId": assessment.reviewerId }).exec();
		return exists === null ? "gone" : "locked";
	}

	const changed = await Application.updateOne(
		{ ...filter, userId: { $ne: assessment.reviewerId }, "assessments.reviewerId": assessment.reviewerId },
		{ $set: { "assessments.$": assessment } },
	).exec();
	return changed.matchedCount === 1 ? "saved" : "gone";
}

/** Notes stay on a finished application too, since staff may still want to say why. */
export async function addNote(
	guildId: string,
	id: string,
	note: Omit<NoteRecord, "noteId">,
): Promise<NoteRecord | null> {
	const filter = recordIn(guildId, id);
	if (filter === null) return null;
	const saved = { ...note, noteId: randomBytes(6).toString("hex") };
	const result = await Application.updateOne(
		{ ...filter, status: { $ne: "draft" }, userId: { $ne: note.authorId } },
		{ $push: { notes: saved } },
	).exec();
	return result.modifiedCount === 1 ? saved : null;
}

export async function requestInterview(
	guildId: string,
	id: string,
	interview: { requestedBy: string; requestedByName: string; at: Date; message: string },
): Promise<StoredApplication | null> {
	const filter = reviewable(guildId, id);
	if (filter === null) return null;
	const row = await Application.findOneAndUpdate(
		{ ...filter, status: { $in: ["submitted", "reviewing"] }, userId: { $ne: interview.requestedBy } },
		{ $set: { status: "interview", interview, message: interview.message } },
		{ returnDocument: "after" },
	)
		.lean<Lean>()
		.exec();
	return row === null ? null : toApplication(row);
}

/** After the interview, back to the inbox for the votes. */
export async function endInterview(guildId: string, id: string): Promise<StoredApplication | null> {
	const filter = reviewable(guildId, id);
	if (filter === null) return null;
	const row = await Application.findOneAndUpdate(
		{ ...filter, status: "interview" },
		[{ $set: { status: { $cond: [{ $gt: [{ $size: "$votes" }, 0] }, "reviewing", "submitted"] } } }],
		{ returnDocument: "after", updatePipeline: true },
	)
		.lean<Lean>()
		.exec();
	return row === null ? null : toApplication(row);
}

export interface Decision {
	status: "accepted" | "rejected";
	by: string | null;
	byName: string | null;
	at: Date;
	message: string;
	override: boolean;
	explanation: string;
	againAt: Date | null;
}

/** Only a waiting application can be decided, so two decisions at once cannot both land; null for the second. */
export async function decideApplication(
	guildId: string,
	id: string,
	decision: Decision,
): Promise<StoredApplication | null> {
	const filter = reviewable(guildId, id);
	if (filter === null) return null;

	const row = await Application.findOneAndUpdate(
		{ ...filter, ...(decision.by === null ? {} : { userId: { $ne: decision.by } }) },
		[
			{
				$set: {
					status: decision.status,
					active: false,
					decidedBy: decision.by,
					decidedByName: decision.byName,
					decidedAt: decision.at,
					message: decision.message,
					override: decision.override,
					explanation: decision.explanation,
					againAt: decision.againAt,
					expiresAt: { $add: [decision.at, { $multiply: ["$retentionDays", DAY_MS] }] },
				},
			},
		],
		{ returnDocument: "after", updatePipeline: true },
	)
		.lean<Lean>()
		.exec();
	return row === null ? null : toApplication(row);
}

export async function setRoleOutcome(
	guildId: string,
	id: string,
	state: "none" | "given" | "failed",
	problem: string | null,
): Promise<void> {
	const filter = recordIn(guildId, id);
	if (filter !== null) await Application.updateOne(filter, { $set: { roleState: state, roleProblem: problem } }).exec();
}

/** Claims a failed role for one retry at a time, so two presses never both try. */
export async function claimRoleRetry(guildId: string, id: string): Promise<StoredApplication | null> {
	const filter = recordIn(guildId, id);
	if (filter === null) return null;
	const row = await Application.findOneAndUpdate(
		{ ...filter, status: "accepted", roleState: "failed" },
		{ $set: { roleState: "none", roleProblem: null } },
		{ returnDocument: "after" },
	)
		.lean<Lean>()
		.exec();
	return row === null ? null : toApplication(row);
}

export async function setReviewMessage(guildId: string, id: string, messageId: string): Promise<void> {
	const filter = recordIn(guildId, id);
	if (filter !== null) await Application.updateOne(filter, { $set: { reviewMessageId: messageId } }).exec();
}

/** Claims one waiting application past its review date and marks it expired; null once there are none left. */
export async function expireNextDue(now: Date): Promise<StoredApplication | null> {
	const row = await Application.findOneAndUpdate(
		{ active: true, status: { $in: UNDER_REVIEW }, reviewBy: { $lte: now } },
		[
			{
				$set: {
					status: "expired",
					active: false,
					decidedAt: now,
					expiresAt: { $add: [now, { $multiply: ["$retentionDays", DAY_MS] }] },
				},
			},
		],
		{ returnDocument: "after", updatePipeline: true },
	)
		.lean<Lean>()
		.exec();
	return row === null ? null : toApplication(row);
}

/* ─── Templates and pictures ──────────────────────────────────────────────────────────────────────────────────── */

export type StoredTemplate = Pick<ApplicationTemplateRecord, "name" | "questions" | "createdAt"> & { id: string };

export async function listTemplates(guildId: string): Promise<StoredTemplate[]> {
	const rows = await ApplicationTemplate.find({ guildId })
		.sort({ createdAt: -1 })
		.lean<(ApplicationTemplateRecord & { _id: Types.ObjectId })[]>()
		.exec();
	return rows.map((row) => ({
		id: row._id.toString(),
		name: row.name,
		questions: row.questions,
		createdAt: row.createdAt,
	}));
}

export async function countTemplates(guildId: string): Promise<number> {
	return ApplicationTemplate.countDocuments({ guildId }).exec();
}

export async function createTemplate(
	guildId: string,
	name: string,
	questions: ApplicationQuestion[],
	createdBy: string | null,
): Promise<void> {
	await ApplicationTemplate.create({ guildId, name, questions, createdBy });
}

export async function findTemplate(guildId: string, id: string): Promise<StoredTemplate | null> {
	const filter = recordIn(guildId, id);
	if (filter === null) return null;
	const row = await ApplicationTemplate.findOne(filter)
		.lean<ApplicationTemplateRecord & { _id: Types.ObjectId }>()
		.exec();
	return row === null
		? null
		: { id: row._id.toString(), name: row.name, questions: row.questions, createdAt: row.createdAt };
}

export async function deleteTemplate(guildId: string, id: string): Promise<boolean> {
	const filter = recordIn(guildId, id);
	if (filter === null) return false;
	return (await ApplicationTemplate.deleteOne(filter).exec()).deletedCount === 1;
}

export type ImageSummary = Pick<ApplicationImageRecord, "contentType" | "bytes" | "width" | "height"> & { id: string };

export async function listImages(guildId: string): Promise<ImageSummary[]> {
	const rows = await ApplicationImage.find({ guildId })
		.select("contentType bytes width height")
		.sort({ createdAt: -1 })
		.lean<(ImageSummary & { _id: Types.ObjectId })[]>()
		.exec();
	return rows.map((row) => ({
		id: row._id.toString(),
		contentType: row.contentType,
		bytes: row.bytes,
		width: row.width,
		height: row.height,
	}));
}

export async function countImages(guildId: string): Promise<number> {
	return ApplicationImage.countDocuments({ guildId }).exec();
}

/** The same picture uploaded twice is kept once, so a double press cannot fill the quota. */
export async function saveImage(image: Omit<ApplicationImageRecord, "createdAt" | "updatedAt">): Promise<ImageSummary> {
	const existing = await ApplicationImage.findOne({ guildId: image.guildId, sha256: image.sha256 })
		.select("contentType bytes width height")
		.lean<ImageSummary & { _id: Types.ObjectId }>()
		.exec();
	if (existing !== null) {
		return {
			id: existing._id.toString(),
			contentType: existing.contentType,
			bytes: existing.bytes,
			width: existing.width,
			height: existing.height,
		};
	}
	try {
		const doc = await ApplicationImage.create(image);
		return {
			id: doc._id.toString(),
			contentType: image.contentType,
			bytes: image.bytes,
			width: image.width,
			height: image.height,
		};
	} catch (error) {
		if (isDuplicateKey(error)) return saveImage(image);
		throw error;
	}
}

export async function findImage(
	guildId: string,
	id: string,
): Promise<Pick<ApplicationImageRecord, "contentType" | "data"> | null> {
	const filter = recordIn(guildId, id);
	if (filter === null) return null;
	return ApplicationImage.findOne(filter)
		.select("contentType data")
		.lean<Pick<ApplicationImageRecord, "contentType" | "data">>()
		.exec();
}

export async function deleteImage(guildId: string, id: string): Promise<boolean> {
	const filter = recordIn(guildId, id);
	if (filter === null) return false;
	return (await ApplicationImage.deleteOne(filter).exec()).deletedCount === 1;
}

/** Leaving a server forgets every application, template and picture it had. */
export async function purgeApplications(guildId: string): Promise<void> {
	await Promise.all([
		Application.deleteMany({ guildId }).exec(),
		ApplicationSettingsConfig.deleteMany({ guildId }).exec(),
		ApplicationTemplate.deleteMany({ guildId }).exec(),
		ApplicationImage.deleteMany({ guildId }).exec(),
	]);
}
