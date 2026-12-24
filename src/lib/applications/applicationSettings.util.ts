import { type Guild, type GuildMember } from "discord.js";
import { type TestifyClient } from "@core/client";
import { UserFacingError } from "@core/errors";
import {
	countWaiting,
	getApplicationConfig,
	listImages,
	saveApplicationConfig,
	saveQuestions,
	setPanelMessage,
	type StoredApplicationConfig,
} from "@database/repositories/applicationRepository";
import { getLevelSettings } from "@database/repositories/levelRepository";
import { applicationPanel } from "@lib/applications/applicationPosts.util";
import { siteUrl } from "@lib/bot/dashboard.util";
import { canPostIn } from "@lib/discord/channels.util";
import { normaliseSettings } from "@lib/levelling/levelling.util";
import { chooserProblem, grantProblem, offerProblem } from "@lib/roles/roleReach.util";
import { readStaffSettings } from "@lib/staff/staffAccess.util";
import {
	APPLICATION_LIMITS,
	type ApplicationConfig,
	type ApplicationQuestion,
	type ApplicationSettings,
	type ApplicationSettingsPatch,
	BUILT_IN_CRITERIA,
	coverHoursSchema,
	type Criterion,
	DEFAULT_APPLICATION_CONFIG,
	DEFAULT_REVIEW_LEVELS,
	DEFAULT_VOTING,
	eligibilitySchema,
	isStaffLevel,
	NO_ELIGIBILITY,
	questionSchema,
	REVIEW_ACTIONS,
	type ReviewLevels,
	type VotingRules,
} from "@testify/shared";

/** A server's applications as a page reads them; a stored value no list offers reads as the default for it. */

const pick = <T>(value: unknown, choices: readonly T[], fallback: T): T =>
	choices.includes(value as T) ? (value as T) : fallback;

const textOr = (value: unknown, fallback: string): string =>
	typeof value === "string" && value.trim() !== "" ? value : fallback;

function votingOf(stored: unknown): VotingRules {
	const given = (stored ?? {}) as Partial<VotingRules>;
	const count = (value: unknown, fallback: number) =>
		Number.isInteger(value) && (value as number) >= 1 && (value as number) <= APPLICATION_LIMITS.maxReviewers
			? (value as number)
			: fallback;
	const minReviewers = count(given.minReviewers, DEFAULT_VOTING.minReviewers);
	return {
		minReviewers,
		approvals: Math.min(count(given.approvals, DEFAULT_VOTING.approvals), minReviewers),
		rejections: Math.min(count(given.rejections, DEFAULT_VOTING.rejections), minReviewers),
		changeVotes: typeof given.changeVotes === "boolean" ? given.changeVotes : DEFAULT_VOTING.changeVotes,
		changeAssessments:
			typeof given.changeAssessments === "boolean" ? given.changeAssessments : DEFAULT_VOTING.changeAssessments,
		confirmation: typeof given.confirmation === "boolean" ? given.confirmation : DEFAULT_VOTING.confirmation,
	};
}

function levelsOf(stored: unknown): ReviewLevels {
	const given = (stored ?? {}) as Partial<Record<string, unknown>>;
	return Object.fromEntries(
		REVIEW_ACTIONS.map((action) => {
			const level = given[action];
			return [action, isStaffLevel(level) ? level : DEFAULT_REVIEW_LEVELS[action]];
		}),
	) as ReviewLevels;
}

function rubricOf(stored: unknown): Criterion[] {
	if (!Array.isArray(stored)) return [...DEFAULT_APPLICATION_CONFIG.rubric];
	return stored
		.filter(
			(item): item is Criterion =>
				typeof item === "object" &&
				item !== null &&
				typeof (item as Criterion).id === "string" &&
				typeof (item as Criterion).label === "string" &&
				((item as Criterion).label !== "" || (BUILT_IN_CRITERIA as readonly string[]).includes((item as Criterion).id)),
		)
		.slice(0, APPLICATION_LIMITS.rubricMax)
		.map((item) => ({ id: item.id, label: item.label }));
}

/** Every stored question is read through the shared schema, so one edited by hand never reaches a page as it is. */
export function questionsOf(stored: unknown): ApplicationQuestion[] {
	if (!Array.isArray(stored)) return [];
	return stored.flatMap((question) => {
		const parsed = questionSchema.safeParse(question);
		return parsed.success ? [parsed.data] : [];
	});
}

export function normaliseApplications(stored: StoredApplicationConfig | null): ApplicationConfig {
	const d = DEFAULT_APPLICATION_CONFIG;
	const eligibility = eligibilitySchema.safeParse(stored?.eligibility);
	const cover = coverHoursSchema.nullable().safeParse(stored?.cover ?? null);
	return {
		enabled: stored?.enabled ?? d.enabled,
		closed: stored?.closed ?? d.closed,
		panelChannelId: stored?.panelChannelId ?? null,
		reviewChannelId: stored?.reviewChannelId ?? null,
		panelTitle: textOr(stored?.panelTitle, d.panelTitle),
		panelDescription: textOr(stored?.panelDescription, d.panelDescription),
		buttonLabel: textOr(stored?.buttonLabel, d.buttonLabel),
		pendingRoleId: stored?.pendingRoleId ?? null,
		acceptedRoleId: stored?.acceptedRoleId ?? null,
		cooldownDays: pick(stored?.cooldownDays, APPLICATION_LIMITS.cooldownChoices, d.cooldownDays),
		expiryDays: pick(stored?.expiryDays, APPLICATION_LIMITS.expiryChoices, d.expiryDays),
		draftDays: pick(stored?.draftDays, APPLICATION_LIMITS.draftChoices, d.draftDays),
		retentionDays: pick(stored?.retentionDays, APPLICATION_LIMITS.retentionChoices, d.retentionDays),
		notifyApplicant: stored?.notifyApplicant ?? d.notifyApplicant,
		interviews: stored?.interviews ?? d.interviews,
		acceptMessage: textOr(stored?.acceptMessage, d.acceptMessage),
		rejectMessage: textOr(stored?.rejectMessage, d.rejectMessage),
		eligibility: eligibility.success ? eligibility.data : NO_ELIGIBILITY,
		voting: votingOf(stored?.voting),
		levels: levelsOf(stored?.levels),
		rubric: rubricOf(stored?.rubric),
		cover: cover.success ? cover.data : null,
		questions: questionsOf(stored?.questions),
		version: stored?.version ?? 0,
	};
}

export async function readApplicationConfig(
	guildId: string,
): Promise<ApplicationConfig & { panelMessageId: string | null }> {
	const stored = await getApplicationConfig(guildId);
	return { ...normaliseApplications(stored), panelMessageId: stored?.panelMessageId ?? null };
}

/** Applications are written on the website, so a bot without the dashboard cannot take them. */
export function takesApplications(client: TestifyClient): boolean {
	return client.env.DASHBOARD_ENABLED && !client.featuresOff.has("applications");
}

/** Where members of this server apply, or null when this bot runs no dashboard to apply on. */
export function applyUrl(client: TestifyClient, guildId: string): string | null {
	const base = siteUrl(client.env);
	return takesApplications(client) && base !== null ? `${base.replace(/\/$/, "")}/apply/${guildId}` : null;
}

/** Where staff open one application, for the review channel's button. */
export function reviewUrl(client: TestifyClient, guildId: string, applicationId: string): string | null {
	const base = siteUrl(client.env);
	return takesApplications(client) && base !== null
		? `${base.replace(/\/$/, "")}/applications/${guildId}/${applicationId}`
		: null;
}

export async function levellingOn(guildId: string): Promise<boolean> {
	return normaliseSettings(await getLevelSettings(guildId)).enabled;
}

function messageUrl(guildId: string, channelId: string | null, messageId: string | null): string | null {
	return channelId === null || messageId === null
		? null
		: `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
}

export async function readApplicationSettings(client: TestifyClient, guild: Guild): Promise<ApplicationSettings> {
	const [config, staff, levelling, waiting, images] = await Promise.all([
		readApplicationConfig(guild.id),
		readStaffSettings(guild.id),
		levellingOn(guild.id),
		countWaiting(guild.id),
		listImages(guild.id),
	]);
	const { panelMessageId, ...rest } = config;

	return {
		...rest,
		canPostPanel: config.panelChannelId !== null && canPostIn(guild, config.panelChannelId),
		canPostReview: config.reviewChannelId !== null && canPostIn(guild, config.reviewChannelId),
		panelMessageUrl: messageUrl(guild.id, config.panelChannelId, panelMessageId),
		applyUrl: applyUrl(client, guild.id),
		staffEnabled: staff.enabled && !client.featuresOff.has("anti-nuke"),
		levellingEnabled: levelling,
		waiting,
		images,
	};
}

/** Why a role cannot be one the bot gives while an application waits: the menu rule, so it never moderates. */
function pendingRoleProblem(reader: GuildMember | undefined, roleId: string, guild: Guild): string | null {
	return reader === undefined
		? offerProblem(undefined, roleId, guild)
		: chooserProblem(reader, roleId, guild, offerProblem);
}

/** An accepted moderator may be given a staff role, so only the grant rule holds, as for a level reward. */
function acceptedRoleProblem(reader: GuildMember | undefined, roleId: string, guild: Guild): string | null {
	return reader === undefined ? grantProblem(undefined, roleId, guild) : chooserProblem(reader, roleId, guild);
}

/** Applications cannot be on with nowhere for staff to read them, or with no website to apply on. */
export async function applyApplicationSettings(
	client: TestifyClient,
	guild: Guild,
	patch: ApplicationSettingsPatch,
	reader: GuildMember | undefined,
	updatedBy: string | null,
): Promise<ApplicationSettings> {
	const current = await readApplicationConfig(guild.id);
	const given = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
	const next = { ...current, ...(given as Partial<ApplicationConfig>) };

	if (patch.enabled === true && !takesApplications(client)) {
		throw new UserFacingError("Applications are written on the web dashboard, and this bot does not run one.");
	}
	if (patch.enabled === true && current.questions.length === 0) {
		throw new UserFacingError("Write at least one question before turning applications on.");
	}
	if (next.enabled && next.reviewChannelId === null) {
		throw new UserFacingError("Pick a channel where staff are told about new applications before turning them on.");
	}
	for (const channelId of [patch.panelChannelId, patch.reviewChannelId]) {
		if (typeof channelId === "string" && !canPostIn(guild, channelId)) {
			throw new UserFacingError("I cannot post in that channel. Pick one I can send messages to.");
		}
	}
	if (typeof patch.pendingRoleId === "string") {
		const problem = pendingRoleProblem(reader, patch.pendingRoleId, guild);
		if (problem !== null) throw new UserFacingError(problem);
	}
	if (typeof patch.acceptedRoleId === "string") {
		const problem = acceptedRoleProblem(reader, patch.acceptedRoleId, guild);
		if (problem !== null) throw new UserFacingError(problem);
	}
	if (
		patch.eligibility?.minLevel !== undefined &&
		patch.eligibility.minLevel !== null &&
		!(await levellingOn(guild.id))
	) {
		throw new UserFacingError("Turn levelling on before asking for a level, or nobody could ever reach it.");
	}

	const { questions: _questions, version: _version, panelMessageId: _panel, ...changes } = next;
	await saveApplicationConfig(guild.id, changes, updatedBy);
	return readApplicationSettings(client, guild);
}

/** The questions, saved only over the version the editor began from; null when somebody saved meanwhile. */
export async function saveApplicationQuestions(
	guild: Guild,
	questions: ApplicationQuestion[],
	version: number,
	updatedBy: string | null,
): Promise<number | null> {
	const images = new Set((await listImages(guild.id)).map((image) => image.id));
	const missing = questions.find((question) => question.imageId !== null && !images.has(question.imageId));
	if (missing !== undefined)
		throw new UserFacingError(`"${missing.title}" points at a picture this server does not have.`);

	return saveQuestions(guild.id, questions, version, updatedBy);
}

/** Posts the panel, or edits the one already there; a panel that moved channel is posted afresh. */
export async function publishApplicationPanel(client: TestifyClient, guild: Guild): Promise<string> {
	const config = await readApplicationConfig(guild.id);
	const url = applyUrl(client, guild.id);
	if (!config.enabled || url === null) throw new UserFacingError("Turn applications on before posting the panel.");
	if (config.panelChannelId === null) throw new UserFacingError("Pick a channel for the panel first.");

	const channel = await guild.channels.fetch(config.panelChannelId).catch(() => null);
	if (channel?.isSendable() !== true || !canPostIn(guild, channel.id)) {
		throw new UserFacingError("I cannot post in the panel's channel. Pick one I can send messages to.");
	}
	const message = applicationPanel(config, url);

	if (config.panelMessageId !== null) {
		const existing = await channel.messages.fetch(config.panelMessageId).catch(() => null);
		if (existing !== null) {
			await existing.edit(message);
			return existing.url;
		}
	}
	const sent = await channel.send(message);
	await setPanelMessage(guild.id, sent.id);
	return sent.url;
}
