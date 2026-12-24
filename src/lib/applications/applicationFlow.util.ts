import { type Guild, type GuildMember, SnowflakeUtil } from "discord.js";
import { DAY_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { toError, UserFacingError } from "@core/errors";
import {
	backToDraft,
	findActiveApplication,
	getApplicationConfig,
	pastApplications,
	rejectedUntil,
	saveDraft,
	setReviewMessage,
	type StoredApplication,
	submitDraft,
	withdrawApplication,
} from "@database/repositories/applicationRepository";
import { getUserLevel } from "@database/repositories/levelRepository";
import { applicantMessage, reviewNotice } from "@lib/applications/applicationPosts.util";
import { refreshReviewNotice, takeRole, tellApplicant } from "@lib/applications/applicationReview.util";
import {
	applyUrl,
	levellingOn,
	normaliseApplications,
	reviewUrl,
	takesApplications,
} from "@lib/applications/applicationSettings.util";
import { canPostIn } from "@lib/discord/channels.util";
import { pickProblem } from "@lib/roles/roleReach.util";
import {
	type AnswerProblem,
	answerProblems,
	type ApplicationConfig,
	type ApplyForm,
	type DraftBody,
	type EligibilityResult,
	forApplicant,
	judgeEligibility,
	keptAnswers,
	type OwnApplication,
	type SubmitBody,
} from "@testify/shared";

/** The applicant's side: who may apply, their draft, sending it and taking it back. Whose it is comes from the session. */

export interface Applicant {
	id: string;
	username: string;
	avatar: string | null;
}

/** Answers that do not fit their questions, carried to the route so the page can mark each field. */
export class AnswerProblemsError extends UserFacingError {
	constructor(readonly problems: AnswerProblem[]) {
		super("Some answers need another look before this can be saved.");
		this.name = "AnswerProblemsError";
	}
}

/** The form was changed since the page read it, so the page reads it again before sending. */
export class FormChangedError extends UserFacingError {
	constructor() {
		super("The server changed its questions while you were writing. Check your answers again, then send.");
		this.name = "FormChangedError";
	}
}

function own(application: StoredApplication, config: ApplicationConfig): OwnApplication {
	const told = ["interview", "accepted", "rejected"].includes(application.status);
	return {
		id: application.id,
		reference: application.reference,
		status: application.status,
		version: application.version,
		// A draft is written against today's form; a sent one keeps the form it was sent with.
		questions: forApplicant(application.status === "draft" ? config.questions : application.questions),
		answers: application.answers,
		timezone: application.timezone,
		ageConfirmed: application.ageConfirmed,
		createdAt: application.createdAt.toISOString(),
		updatedAt: application.updatedAt.toISOString(),
		submittedAt: application.submittedAt?.toISOString() ?? null,
		decidedAt: application.decidedAt?.toISOString() ?? null,
		message: told ? application.message : "",
		againAt: application.againAt?.toISOString() ?? null,
	};
}

/** What the applying page can say about a server it is shown, or null for one that takes no applications here. */
async function takingGuild(
	client: TestifyClient,
	guildId: string,
): Promise<{ guild: Guild; config: ApplicationConfig } | null> {
	const guild = client.guilds.cache.get(guildId);
	if (guild === undefined || !takesApplications(client)) return null;
	const config = normaliseApplications(await getApplicationConfig(guild.id));
	return config.enabled ? { guild, config } : null;
}

/** Every rule the server set, read live for this person now. */
export async function eligibilityOf(
	guild: Guild,
	config: ApplicationConfig,
	member: GuildMember | null,
	userId: string,
	options: { otherActive: boolean; readMfa: () => Promise<boolean | null>; now: Date },
): Promise<EligibilityResult> {
	const { eligibility } = config;
	const [againAt, level, mfa] = await Promise.all([
		rejectedUntil(guild.id, userId, options.now),
		eligibility.minLevel === null || member === null
			? Promise.resolve(null)
			: levellingOn(guild.id).then(async (on) => (on ? ((await getUserLevel(guild.id, userId))?.level ?? 0) : null)),
		eligibility.requireMfa ? options.readMfa().catch(() => null) : Promise.resolve(null),
	]);

	return judgeEligibility(
		{
			inServer: member !== null,
			open: config.enabled && !config.closed,
			otherActive: options.otherActive,
			againAt,
			level,
			joinedAt: member?.joinedAt ?? null,
			accountCreatedAt: new Date(SnowflakeUtil.timestampFrom(userId)),
			mfa,
		},
		eligibility,
		options.now.getTime(),
	);
}

export async function readApplyForm(
	client: TestifyClient,
	guildId: string,
	applicant: Applicant,
	readMfa: () => Promise<boolean | null>,
): Promise<ApplyForm | null> {
	const taking = await takingGuild(client, guildId);
	if (taking === null) return null;
	const { guild, config } = taking;

	const [member, current, history] = await Promise.all([
		guild.members.fetch(applicant.id).catch(() => null),
		findActiveApplication(guild.id, applicant.id),
		pastApplications(guild.id, applicant.id),
	]);
	const eligibility = await eligibilityOf(guild, config, member, applicant.id, {
		otherActive: current !== null && current.status !== "draft",
		readMfa,
		now: new Date(),
	});

	return {
		server: { id: guild.id, name: guild.name, iconUrl: guild.iconURL({ size: 64 }) },
		enabled: config.enabled,
		open: config.enabled && !config.closed,
		panelTitle: config.panelTitle,
		panelDescription: config.panelDescription,
		questions: forApplicant(config.questions),
		version: config.version,
		draftDays: config.draftDays,
		minAge: config.eligibility.minAge,
		eligibility,
		current: current === null ? null : own(current, config),
		history: history.map((application) => own(application, config)),
	};
}

/** Refuses anybody the rules turn away, naming the first reason; the page already shows every one of them. */
async function requireEligible(
	guild: Guild,
	config: ApplicationConfig,
	applicant: Applicant,
	readMfa: () => Promise<boolean | null>,
): Promise<{ member: GuildMember; eligibility: EligibilityResult }> {
	const member = await guild.members.fetch(applicant.id).catch(() => null);
	const current = await findActiveApplication(guild.id, applicant.id);
	if (current !== null && current.status !== "draft") {
		throw new UserFacingError("Your application to this server is already waiting for a decision.");
	}
	const eligibility = await eligibilityOf(guild, config, member, applicant.id, {
		otherActive: false,
		readMfa,
		now: new Date(),
	});
	if (member === null || !eligibility.eligible) {
		throw new UserFacingError("You cannot apply to this server right now. The page lists what is missing.");
	}
	return { member, eligibility };
}

function checkedAnswers(config: ApplicationConfig, body: DraftBody, final: boolean): DraftBody["answers"] {
	const answers = keptAnswers(config.questions, body.answers);
	const problems = answerProblems(config.questions, answers, final);
	if (problems.length > 0) throw new AnswerProblemsError(problems);
	return answers;
}

export async function saveOwnDraft(
	client: TestifyClient,
	guildId: string,
	applicant: Applicant,
	body: DraftBody,
	readMfa: () => Promise<boolean | null>,
): Promise<OwnApplication | null> {
	const taking = await takingGuild(client, guildId);
	if (taking === null) return null;
	const { guild, config } = taking;
	await requireEligible(guild, config, applicant, readMfa);

	const now = Date.now();
	const saved = await saveDraft({
		guildId: guild.id,
		userId: applicant.id,
		username: applicant.username,
		avatar: applicant.avatar,
		version: config.version,
		answers: checkedAnswers(config, body, false),
		timezone: body.timezone,
		ageConfirmed: body.ageConfirmed,
		retentionDays: config.retentionDays,
		expiresAt: new Date(now + config.draftDays * DAY_MS),
	});
	if (saved.kind === "waiting")
		throw new UserFacingError("Your application to this server is already waiting for a decision.");
	return own(saved.application, config);
}

/** Gives the role that marks somebody as waiting; one that cannot be given is noted and the application still goes. */
async function givePendingRole(
	client: TestifyClient,
	guild: Guild,
	member: GuildMember,
	roleId: string | null,
): Promise<void> {
	if (roleId === null) return;
	const role = guild.roles.cache.get(roleId);
	if (pickProblem(role, guild) !== null || role === undefined) {
		client.logger.warn(
			{ guildId: guild.id, roleId },
			"[APPLICATIONS] The waiting role could not be given. Check it sits below the bot's highest role and moderates nothing.",
		);
		return;
	}
	await member.roles.add(role, "Moderator application sent").catch((error: unknown) => {
		client.logger.warn({ err: toError(error), guildId: guild.id }, "[APPLICATIONS] Discord refused the waiting role.");
	});
}

export async function submitOwn(
	client: TestifyClient,
	guildId: string,
	applicant: Applicant,
	body: SubmitBody,
	readMfa: () => Promise<boolean | null>,
): Promise<OwnApplication | null> {
	const taking = await takingGuild(client, guildId);
	if (taking === null) return null;
	const { guild, config } = taking;
	if (body.version !== config.version) throw new FormChangedError();

	const { member, eligibility } = await requireEligible(guild, config, applicant, readMfa);
	if (config.eligibility.minAge !== null && !body.ageConfirmed) {
		throw new AnswerProblemsError([{ questionId: "age", code: "must_confirm" }]);
	}
	const answers = checkedAnswers(config, body, true);
	if (config.reviewChannelId === null || !canPostIn(guild, config.reviewChannelId)) {
		throw new UserFacingError("This server cannot take applications right now. Try again later.");
	}

	const now = new Date();
	const draft = await saveOwnDraft(client, guildId, applicant, body, readMfa);
	if (draft === null) return null;
	const sent = await submitDraft(guild.id, applicant.id, {
		questions: config.questions,
		answers,
		version: config.version,
		eligibility,
		timezone: body.timezone,
		ageConfirmed: body.ageConfirmed,
		at: now,
		reviewBy: new Date(now.getTime() + config.expiryDays * DAY_MS),
		retentionDays: config.retentionDays,
	});
	if (sent === null) throw new UserFacingError("Your application to this server is already waiting for a decision.");

	const channel = await guild.channels.fetch(config.reviewChannelId).catch(() => null);
	try {
		if (channel?.isSendable() !== true) throw new Error("The review channel is not one the bot can post in.");
		const posted = await channel.send(reviewNotice(sent, reviewUrl(client, guild.id, sent.id)));
		await setReviewMessage(guild.id, sent.id, posted.id);
	} catch (error) {
		// An application staff are never told about would wait unseen, so it goes back to being a draft.
		await backToDraft(guild.id, sent.id, new Date(now.getTime() + config.draftDays * DAY_MS));
		client.logger.warn(
			{ err: toError(error), guildId: guild.id },
			"[APPLICATIONS] The review channel refused the notice, so the application was handed back. Check the bot can post there.",
		);
		throw new UserFacingError("This server cannot take applications right now. Try again later.");
	}

	await givePendingRole(client, guild, member, config.pendingRoleId);
	if (config.notifyApplicant) {
		await tellApplicant(
			client,
			sent,
			applicantMessage("submitted", guild.name, sent.reference, "", applyUrl(client, guild.id)),
		);
	}
	return own(sent, config);
}

/** A draft is simply forgotten; a sent application is kept as withdrawn and staff's notice says so. */
export async function withdrawOwn(
	client: TestifyClient,
	guildId: string,
	applicant: Applicant,
): Promise<OwnApplication | "deleted" | null> {
	const guild = client.guilds.cache.get(guildId);
	if (guild === undefined) return null;
	const config = normaliseApplications(await getApplicationConfig(guild.id));

	const result = await withdrawApplication(guild.id, applicant.id, new Date());
	if (result === null) throw new UserFacingError("You have no application to this server to take back.");
	if (result === "deleted") return result;

	await refreshReviewNotice(client, guild, config, result);
	await takeRole(client, guild, result.userId, config.pendingRoleId, "Moderator application withdrawn");
	return own(result, config);
}
