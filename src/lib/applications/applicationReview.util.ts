import { type Guild, PermissionFlagsBits, SnowflakeUtil } from "discord.js";
import { DAY_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { toError, UserFacingError } from "@core/errors";
import {
	addNote,
	applicationGuildIds,
	applicationStats,
	castVote,
	claimRoleRetry,
	countWaiting,
	decideApplication,
	endInterview,
	expireNextDue,
	findApplication,
	getApplicationConfig,
	listApplications,
	requestInterview,
	saveAssessment,
	setRoleOutcome,
	waitingOrder,
	type StoredApplication,
} from "@database/repositories/applicationRepository";
import { getUserLevel } from "@database/repositories/levelRepository";
import { type Reviewer, reviewerOf } from "@lib/applications/applicationAccess.util";
import { applicantMessage, reviewNotice } from "@lib/applications/applicationPosts.util";
import {
	applyUrl,
	normaliseApplications,
	reviewUrl,
	takesApplications,
} from "@lib/applications/applicationSettings.util";
import {
	type ApplicationConfig,
	type ApplicationDetail,
	type ApplicationSummary,
	type DecisionBody,
	type GuildInbox,
	isOverride,
	type Rating,
	RATINGS,
	type ReviewableServer,
	type ReviewAction,
	type ReviewInbox,
	type ReviewStats,
	scoreKnowledge,
	tallyVotes,
	type VoteChoice,
} from "@testify/shared";

/** Staff's side: the inbox, one application, votes, assessments, notes, interviews and the decision. */

const MAX_EXPIRED_A_RUN = 50;

export function avatarOf(userId: string, avatar: string | null): string | null {
	return avatar === null ? null : `https://cdn.discordapp.com/avatars/${userId}/${avatar}.png?size=128`;
}

/** Direct messages can be closed, which is the applicant's own setting and never a failure of the decision. */
export async function tellApplicant(
	client: TestifyClient,
	application: Pick<StoredApplication, "userId" | "guildId">,
	content: string,
): Promise<void> {
	await client.users
		.fetch(application.userId)
		.then((user) => user.send({ content, allowedMentions: { parse: [] } }))
		.catch(() => {
			client.logger.debug({ guildId: application.guildId }, "[APPLICATIONS] Could not message the applicant.");
		});
}

/** Why the bot cannot give or take this role itself, or null when it can. */
export function roleProblem(guild: Guild, roleId: string): string | null {
	const role = guild.roles.cache.get(roleId);
	if (role === undefined) return "The role was deleted.";
	if (role.managed || role.id === guild.id) return `${role.name} is managed by Discord or an integration.`;
	const me = guild.members.me;
	if (me?.permissions.has(PermissionFlagsBits.ManageRoles) !== true)
		return "The bot needs the Manage Roles permission.";
	if (role.position >= me.roles.highest.position) return `${role.name} sits at or above the bot's own highest role.`;
	return null;
}

export async function takeRole(
	client: TestifyClient,
	guild: Guild,
	userId: string,
	roleId: string | null,
	reason: string,
): Promise<void> {
	if (roleId === null || roleProblem(guild, roleId) !== null) return;
	const member = await guild.members.fetch(userId).catch(() => null);
	if (member?.roles.cache.has(roleId) !== true) return;
	await member.roles.remove(roleId, reason).catch((error: unknown) => {
		client.logger.debug({ err: toError(error), guildId: guild.id }, "[APPLICATIONS] Could not take a role back.");
	});
}

/** Gives the accepted role and records how it went, so a failure can be retried without accepting twice. */
async function giveAcceptedRole(
	client: TestifyClient,
	guild: Guild,
	application: StoredApplication,
	roleId: string | null,
): Promise<void> {
	if (roleId === null) return;
	const problem = roleProblem(guild, roleId);
	const member = problem === null ? await guild.members.fetch(application.userId).catch(() => null) : null;

	let failed = problem ?? (member === null ? "They are no longer in the server." : null);
	if (failed === null && member !== null) {
		failed = await member.roles.add(roleId, "Moderator application accepted").then(
			() => null,
			(error: unknown) => {
				client.logger.warn(
					{ err: toError(error), guildId: guild.id },
					"[APPLICATIONS] Discord refused the accepted role.",
				);
				return "Discord refused to give the role.";
			},
		);
	}
	await setRoleOutcome(guild.id, application.id, failed === null ? "given" : "failed", failed);
}

/** Staff's notice follows the application; one that cannot be edited is a note in the log, never a failure. */
export async function refreshReviewNotice(
	client: TestifyClient,
	guild: Guild,
	config: Pick<ApplicationConfig, "reviewChannelId">,
	application: StoredApplication,
): Promise<void> {
	if (config.reviewChannelId === null || application.reviewMessageId === null) return;
	try {
		const channel = await guild.channels.fetch(config.reviewChannelId);
		if (channel?.isTextBased() !== true) return;
		const message = await channel.messages.fetch(application.reviewMessageId);
		await message.edit(reviewNotice(application, reviewUrl(client, guild.id, application.id)));
	} catch (error) {
		client.logger.debug(
			{ err: toError(error), guildId: guild.id },
			"[APPLICATIONS] The review notice could not be updated. It may have been deleted.",
		);
	}
}

function summaryOf(application: StoredApplication, config: ApplicationConfig, readerId: string): ApplicationSummary {
	return {
		id: application.id,
		reference: application.reference,
		userId: application.userId,
		username: application.username,
		avatarUrl: avatarOf(application.userId, application.avatar),
		status: application.status,
		submittedAt: application.submittedAt?.toISOString() ?? null,
		decidedAt: application.decidedAt?.toISOString() ?? null,
		tally: tallyVotes(application.votes, config.voting),
		myVote: application.votes.find((vote) => vote.reviewerId === readerId)?.vote ?? null,
	};
}

async function configOf(guildId: string): Promise<ApplicationConfig> {
	return normaliseApplications(await getApplicationConfig(guildId));
}

/** Every server the reader reviews for, among the servers they are in; read live, one server at a time. */
export async function readReviewableServers(
	client: TestifyClient,
	userId: string,
	memberOf: ReadonlySet<string> | null,
): Promise<ReviewableServer[]> {
	const ids = (await applicationGuildIds()).filter((id) => memberOf === null || memberOf.has(id));
	const servers: ReviewableServer[] = [];
	for (const id of ids) {
		const guild = client.guilds.cache.get(id);
		if (guild === undefined) continue;
		const reviewer = await reviewerOf(client, guild, userId, await configOf(guild.id));
		if (reviewer === null) continue;
		servers.push({
			id: guild.id,
			name: guild.name,
			iconUrl: guild.iconURL({ size: 64 }),
			waiting: await countWaiting(guild.id, userId),
		});
	}
	return servers;
}

/** The reader as a reviewer of this server, or a refusal every route words the same way. */
export async function requireReviewer(
	client: TestifyClient,
	guild: Guild,
	userId: string,
	action: ReviewAction = "view",
): Promise<{ reviewer: Reviewer; config: ApplicationConfig }> {
	const config = await configOf(guild.id);
	const reviewer = await reviewerOf(client, guild, userId, config);
	if (reviewer === null) throw new ReviewRefusal("not_reviewer");
	if (!reviewer.access.can[action]) throw new ReviewRefusal("level");
	return { reviewer, config };
}

/** Why a reviewer was turned away, for the route to answer as 404 or 403. */
export class ReviewRefusal extends Error {
	constructor(readonly reason: "not_reviewer" | "level" | "gone") {
		super(reason);
		this.name = "ReviewRefusal";
	}
}

export async function readReviewInbox(
	client: TestifyClient,
	guild: Guild,
	userId: string,
	query: { status: Parameters<typeof listApplications>[1]; page: number; perPage: number },
): Promise<ReviewInbox> {
	const { reviewer, config } = await requireReviewer(client, guild, userId);
	const [list, stored] = await Promise.all([
		listApplications(guild.id, query.status, { skip: (query.page - 1) * query.perPage, limit: query.perPage }, userId),
		applicationStats(guild.id, userId),
	]);
	const by = stored.byStatus;
	const waiting = (by.submitted ?? 0) + (by.reviewing ?? 0) + (by.interview ?? 0);
	const stats: ReviewStats = {
		received: Object.values(by).reduce((sum, count) => sum + count, 0),
		waiting,
		needYou: reviewer.access.can.vote
			? stored.waiting.filter(({ votes }) => votes.every((vote) => vote.reviewerId !== userId)).length
			: 0,
		ready: stored.waiting.filter(({ votes }) => tallyVotes(votes, config.voting).quorum).length,
		accepted: by.accepted ?? 0,
		rejected: by.rejected ?? 0,
		averageHours: stored.decided.count === 0 ? null : stored.decided.hours / stored.decided.count,
	};

	return {
		server: { id: guild.id, name: guild.name, iconUrl: guild.iconURL({ size: 64 }) },
		you: reviewer.access,
		stats,
		applications: {
			items: list.items.map((application) => summaryOf(application, config, userId)),
			total: list.total,
			page: query.page,
			perPage: query.perPage,
		},
	};
}

/** Nobody reads the staff side of their own application, so it answers as if it were not there. */
async function reviewable(guild: Guild, applicationId: string, readerId: string): Promise<StoredApplication> {
	const application = await findApplication(guild.id, applicationId);
	if (application === null || application.userId === readerId) throw new ReviewRefusal("gone");
	return application;
}

const ratingsOf = (ratings: Record<string, string>): Record<string, Rating> =>
	Object.fromEntries(
		Object.entries(ratings).filter((entry): entry is [string, Rating] =>
			(RATINGS as readonly string[]).includes(entry[1]),
		),
	);

/** Read by when it was sent rather than by place, so one just decided still leads on to those left waiting. */
export function besideOf(
	waiting: readonly { id: string; submittedAt: Date }[],
	{ id, submittedAt }: Pick<StoredApplication, "id" | "submittedAt">,
): { previous: string | null; next: string | null } {
	const at = submittedAt?.getTime() ?? 0;
	const others = waiting.filter((application) => application.id !== id);
	return {
		previous: others.findLast((application) => application.submittedAt.getTime() > at)?.id ?? null,
		next: others.find((application) => application.submittedAt.getTime() <= at)?.id ?? null,
	};
}

/** What waits on this reader in one server, for its inbox; nothing for somebody who may not read applications there. */
export async function waitingFor(
	client: TestifyClient,
	guild: Guild,
	userId: string,
	limit: number,
): Promise<GuildInbox["applications"]> {
	const none = { total: 0, items: [] };
	if (!takesApplications(client)) return none;
	const reviewer = await reviewerOf(client, guild, userId, await configOf(guild.id));
	if (reviewer === null) return none;

	const { items, total } = await listApplications(guild.id, "waiting", { skip: 0, limit }, userId);
	return {
		total,
		items: items.map((application) => ({
			id: application.id,
			reference: application.reference,
			username: application.username,
			submittedAt: (application.submittedAt ?? application.createdAt).toISOString(),
		})),
	};
}

export async function readDetail(
	client: TestifyClient,
	guild: Guild,
	userId: string,
	applicationId: string,
): Promise<ApplicationDetail> {
	const { reviewer, config } = await requireReviewer(client, guild, userId);
	const application = await reviewable(guild, applicationId, userId);
	const member = await guild.members.fetch(application.userId).catch(() => null);
	const level = member === null ? null : ((await getUserLevel(guild.id, application.userId))?.level ?? 0);
	const decided = ["accepted", "rejected", "expired", "withdrawn"] as const;
	const decision = decided.find((status) => status === application.status);
	const beside = besideOf(await waitingOrder(guild.id, userId), application);

	return {
		...summaryOf(application, config, userId),
		applicant: {
			inServer: member !== null,
			accountCreatedAt: new Date(SnowflakeUtil.timestampFrom(application.userId)).toISOString(),
			joinedAt: member?.joinedAt?.toISOString() ?? null,
			level,
		},
		eligibility: application.eligibility ?? { eligible: false, checks: [] },
		ageConfirmed: application.ageConfirmed,
		questions: application.questions,
		answers: application.answers,
		timezone: application.timezone,
		score: scoreKnowledge(application.questions, application.answers),
		votes: application.votes.map((vote) => ({
			reviewerId: vote.reviewerId,
			reviewerName: vote.reviewerName,
			level: vote.level,
			vote: vote.vote,
			comment: vote.comment,
			at: vote.at.toISOString(),
			history: vote.history.map((past) => ({
				vote: past.vote,
				comment: past.comment ?? "",
				at: past.at.toISOString(),
			})),
		})),
		assessments: application.assessments.map((assessment) => ({
			reviewerId: assessment.reviewerId,
			reviewerName: assessment.reviewerName,
			ratings: ratingsOf(assessment.ratings),
			comment: assessment.comment,
			at: assessment.at.toISOString(),
		})),
		notes: reviewer.access.can.note
			? application.notes.map((note) => ({
					id: note.noteId,
					authorId: note.authorId,
					authorName: note.authorName,
					text: note.text,
					at: note.at.toISOString(),
				}))
			: [],
		interview:
			application.interview === null
				? null
				: {
						byName: application.interview.requestedByName,
						at: application.interview.at.toISOString(),
						message: application.interview.message,
					},
		decision:
			decision === undefined || application.decidedAt === null
				? null
				: {
						status: decision,
						byName: application.decidedByName,
						at: application.decidedAt.toISOString(),
						message: application.message,
						override: application.override,
						explanation: application.explanation,
					},
		role: { state: application.roleState, problem: application.roleProblem },
		rubric: config.rubric,
		cover: config.cover,
		voting: config.voting,
		interviews: config.interviews,
		...beside,
		you: reviewer.access,
		yourId: userId,
	};
}

interface Actor {
	id: string;
	name: string;
}

/** Finishes an application: records it, gives or takes the roles, updates staff's notice and tells the applicant. */
async function finish(
	client: TestifyClient,
	guild: Guild,
	config: ApplicationConfig,
	decided: StoredApplication,
): Promise<void> {
	await takeRole(client, guild, decided.userId, config.pendingRoleId, "Moderator application decided");
	if (decided.status === "accepted") await giveAcceptedRole(client, guild, decided, config.acceptedRoleId);
	await refreshReviewNotice(client, guild, config, decided);
	if (config.notifyApplicant && (decided.status === "accepted" || decided.status === "rejected")) {
		await tellApplicant(
			client,
			decided,
			applicantMessage(decided.status, guild.name, decided.reference, decided.message, applyUrl(client, guild.id)),
		);
	}
}

const againAfter = (config: ApplicationConfig, at: Date): Date | null =>
	config.cooldownDays === 0 ? null : new Date(at.getTime() + config.cooldownDays * DAY_MS);

/** With confirmation off, votes that reach a threshold decide on their own, in the server's own words. */
async function decideByVotes(
	client: TestifyClient,
	guild: Guild,
	config: ApplicationConfig,
	id: string,
): Promise<void> {
	if (config.voting.confirmation) return;
	const application = await findApplication(guild.id, id);
	if (application === null) return;
	const tally = tallyVotes(application.votes, config.voting);
	if (tally.leaning === null) return;

	const at = new Date();
	const decided = await decideApplication(guild.id, id, {
		status: tally.leaning,
		by: null,
		byName: null,
		at,
		message: tally.leaning === "accepted" ? config.acceptMessage : config.rejectMessage,
		override: false,
		explanation: "",
		againAt: tally.leaning === "rejected" ? againAfter(config, at) : null,
	});
	if (decided !== null) await finish(client, guild, config, decided);
}

export async function voteOn(
	client: TestifyClient,
	guild: Guild,
	actor: Actor,
	applicationId: string,
	body: { vote: VoteChoice; comment: string },
): Promise<ApplicationDetail> {
	const { reviewer, config } = await requireReviewer(client, guild, actor.id, "vote");
	if (body.vote === "interview" && !config.interviews)
		throw new UserFacingError("This server does not hold interviews.");
	await reviewable(guild, applicationId, actor.id);

	const cast = await castVote(
		guild.id,
		applicationId,
		{
			reviewerId: actor.id,
			reviewerName: actor.name,
			level: reviewer.access.manager ? "manager" : (reviewer.access.level ?? "helper"),
			vote: body.vote,
			comment: body.comment,
			at: new Date(),
		},
		config.voting.changeVotes,
	);
	if (cast === "locked") throw new UserFacingError("This server does not let a vote be changed once it is cast.");
	if (cast === "gone") throw new UserFacingError("That application is no longer waiting for votes.");

	const application = await findApplication(guild.id, applicationId);
	if (application !== null) await refreshReviewNotice(client, guild, config, application);
	await decideByVotes(client, guild, config, applicationId);
	return readDetail(client, guild, actor.id, applicationId);
}

export async function assessOn(
	client: TestifyClient,
	guild: Guild,
	actor: Actor,
	applicationId: string,
	body: { ratings: Record<string, Rating>; comment: string },
): Promise<ApplicationDetail> {
	const { config } = await requireReviewer(client, guild, actor.id, "vote");
	await reviewable(guild, applicationId, actor.id);
	const criteria = new Set(config.rubric.map((criterion) => criterion.id));
	const ratings = Object.fromEntries(Object.entries(body.ratings).filter(([id]) => criteria.has(id)));

	const saved = await saveAssessment(
		guild.id,
		applicationId,
		{ reviewerId: actor.id, reviewerName: actor.name, ratings, comment: body.comment, at: new Date() },
		config.voting.changeAssessments,
	);
	if (saved === "locked")
		throw new UserFacingError("This server does not let an assessment be changed once it is saved.");
	if (saved === "gone") throw new UserFacingError("That application is no longer waiting for a review.");
	return readDetail(client, guild, actor.id, applicationId);
}

export async function noteOn(
	client: TestifyClient,
	guild: Guild,
	actor: Actor,
	applicationId: string,
	text: string,
): Promise<ApplicationDetail> {
	await requireReviewer(client, guild, actor.id, "note");
	await reviewable(guild, applicationId, actor.id);
	const note = await addNote(guild.id, applicationId, {
		authorId: actor.id,
		authorName: actor.name,
		text,
		at: new Date(),
	});
	if (note === null) throw new ReviewRefusal("gone");
	return readDetail(client, guild, actor.id, applicationId);
}

export async function interviewOn(
	client: TestifyClient,
	guild: Guild,
	actor: Actor,
	applicationId: string,
	message: string,
): Promise<ApplicationDetail> {
	const { config } = await requireReviewer(client, guild, actor.id, "interview");
	await reviewable(guild, applicationId, actor.id);
	const updated = await requestInterview(guild.id, applicationId, {
		requestedBy: actor.id,
		requestedByName: actor.name,
		at: new Date(),
		message,
	});
	if (updated === null)
		throw new UserFacingError("That application is not waiting for review, or already has an interview.");

	await refreshReviewNotice(client, guild, config, updated);
	if (config.notifyApplicant) {
		await tellApplicant(
			client,
			updated,
			applicantMessage("interview", guild.name, updated.reference, message, applyUrl(client, guild.id)),
		);
	}
	return readDetail(client, guild, actor.id, applicationId);
}

export async function endInterviewOn(
	client: TestifyClient,
	guild: Guild,
	actor: Actor,
	applicationId: string,
): Promise<ApplicationDetail> {
	const { config } = await requireReviewer(client, guild, actor.id, "interview");
	await reviewable(guild, applicationId, actor.id);
	const updated = await endInterview(guild.id, applicationId);
	if (updated === null) throw new UserFacingError("That application is not waiting on an interview.");
	await refreshReviewNotice(client, guild, config, updated);
	return readDetail(client, guild, actor.id, applicationId);
}

/** A decision against the votes, or before they point anywhere, needs saying so and why; the store refuses a second one. */
export async function decideOn(
	client: TestifyClient,
	guild: Guild,
	actor: Actor,
	applicationId: string,
	body: DecisionBody,
): Promise<ApplicationDetail> {
	const { config } = await requireReviewer(client, guild, actor.id, "decide");
	const application = await reviewable(guild, applicationId, actor.id);
	const override = isOverride(body.status, tallyVotes(application.votes, config.voting));
	if (override && !body.override) {
		throw new UserFacingError("This goes against the votes, or comes before they are in. Say so and explain why.");
	}

	const at = new Date();
	const decided = await decideApplication(guild.id, applicationId, {
		status: body.status,
		by: actor.id,
		byName: actor.name,
		at,
		message:
			body.message !== "" ? body.message : body.status === "accepted" ? config.acceptMessage : config.rejectMessage,
		override,
		explanation: override ? body.explanation : "",
		againAt: body.status === "rejected" ? againAfter(config, at) : null,
	});
	if (decided === null) throw new UserFacingError("That application has already been decided.");

	await finish(client, guild, config, decided);
	return readDetail(client, guild, actor.id, applicationId);
}

/** Tries the accepted role again; the claim means two presses never both try, and nothing is accepted a second time. */
export async function retryRoleOn(
	client: TestifyClient,
	guild: Guild,
	actor: Actor,
	applicationId: string,
): Promise<ApplicationDetail> {
	const { config } = await requireReviewer(client, guild, actor.id, "decide");
	await reviewable(guild, applicationId, actor.id);
	const claimed = await claimRoleRetry(guild.id, applicationId);
	if (claimed === null) throw new UserFacingError("There is no failed role to try again.");
	await giveAcceptedRole(client, guild, claimed, config.acceptedRoleId);
	return readDetail(client, guild, actor.id, applicationId);
}

/** Applications nobody decided in time; each is claimed as it expires, so two runs cannot both handle one. */
export async function expireDueApplications(client: TestifyClient, now = new Date()): Promise<number> {
	let expired = 0;
	for (; expired < MAX_EXPIRED_A_RUN; expired += 1) {
		const application = await expireNextDue(now);
		if (application === null) break;
		const guild = client.guilds.cache.get(application.guildId);
		if (guild === undefined) continue;
		const config = await configOf(guild.id);
		await takeRole(client, guild, application.userId, config.pendingRoleId, "Moderator application expired");
		await refreshReviewNotice(client, guild, config, application);
	}
	return expired;
}
