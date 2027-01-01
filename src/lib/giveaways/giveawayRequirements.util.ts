import { type Guild, GuildFeature, type GuildMember } from "discord.js";
import { DAY_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { UserFacingError } from "@core/errors";
import { type EntryHeld } from "@database/models/giveaway.schema";
import { lastPunished } from "@database/repositories/caseRepository";
import { lookAtAccount } from "@database/repositories/economyRepository";
import { lastWinOf, type StoredGiveaway } from "@database/repositories/giveawayRepository";
import { memberDays, since } from "@database/repositories/insightsRepository";
import { getInviteSettings, standingOf } from "@database/repositories/inviteRepository";
import { getLevelSettings, getUserLevel } from "@database/repositories/levelRepository";
import { getWarnings } from "@database/repositories/moderationRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { foundIn } from "@lib/economy/collection.util";
import { CATCHES } from "@lib/economy/gathering.util";
import { cooldownOf } from "@lib/economy/rewards.util";
import { activity } from "@lib/info/activity.util";
import { normaliseSettings } from "@lib/levelling/levelling.util";
import {
	type GiveawayRequirement,
	isExcluding,
	isLasting,
	REQUIREMENT_KINDS,
	type RequirementKind,
	splitRequirements,
} from "@testify/shared";

/** Whether somebody meets what a giveaway asks, and how far off they are. The draw holds them only to what can be lost. */

/** What is known about one person; only what the giveaway asks about is ever read. */
export interface EntrantFacts {
	now: Date;
	roleIds: readonly string[];
	boosting: boolean;
	wearsTag: boolean;
	accountMade: Date;
	joined: Date | null;
	level: number;
	/** Messages by UTC day. */
	days: ReadonlyMap<string, number>;
	invited: number;
	streak: number;
	quests: number;
	prestige: number;
	catches: number;
	lastWin: Date | null;
	lastPunished: Date | null;
}

export interface RequirementProgress {
	requirement: GiveawayRequirement;
	met: boolean;
	/** How much of the number they have. */
	have?: number;
	/** When waiting alone is enough to meet it. */
	from?: Date;
}

const after = (at: Date, days: number): Date => new Date(at.getTime() + days * DAY_MS);

export function requirementProgress(requirement: GiveawayRequirement, facts: EntrantFacts): RequirementProgress {
	const reached = (have: number, count: number): RequirementProgress => ({ requirement, met: have >= count, have });
	const waited = (at: Date | null, days: number, ifNever: boolean): RequirementProgress => {
		if (at === null) return { requirement, met: ifNever };
		const from = after(at, days);
		return from <= facts.now ? { requirement, met: true } : { requirement, met: false, from };
	};

	switch (requirement.kind) {
		case "roles": {
			const holds = (roleId: string): boolean => facts.roleIds.includes(roleId);
			const met = requirement.all ? requirement.roleIds.every(holds) : requirement.roleIds.some(holds);
			return { requirement, met };
		}
		case "notRoles":
			return { requirement, met: !requirement.roleIds.some((roleId) => facts.roleIds.includes(roleId)) };
		case "booster":
			return { requirement, met: facts.boosting };
		case "serverTag":
			return { requirement, met: facts.wearsTag };
		case "accountAge":
			return waited(facts.accountMade, requirement.count, false);
		case "memberFor":
			return waited(facts.joined, requirement.count, false);
		case "noWin":
			return waited(facts.lastWin, requirement.count, true);
		case "cleanRecord":
			return waited(facts.lastPunished, requirement.count, true);
		case "messages":
		case "activeDays": {
			const first = since(requirement.days, facts.now);
			const counted = [...facts.days].filter(([day, messages]) => day >= first && messages > 0);
			const sent = counted.reduce((sum, [, messages]) => sum + messages, 0);
			return reached(requirement.kind === "messages" ? sent : counted.length, requirement.count);
		}
		case "level":
			return reached(facts.level, requirement.count);
		case "invites":
			return reached(facts.invited, requirement.count);
		case "streak":
			return reached(facts.streak, requirement.count);
		case "quests":
			return reached(facts.quests, requirement.count);
		case "prestige":
			return reached(facts.prestige, requirement.count);
		case "catches":
			return reached(facts.catches, requirement.count);
		case "question":
			return { requirement, met: false };
	}
}

const ECONOMY_KINDS: readonly RequirementKind[] = ["streak", "quests", "prestige", "catches"];

type MemberFacts = Pick<EntrantFacts, "roleIds" | "boosting" | "wearsTag" | "accountMade" | "joined">;

function memberFacts(member: GuildMember): MemberFacts {
	const tag = member.user.primaryGuild;
	return {
		roleIds: [...member.roles.cache.keys()],
		boosting: member.premiumSince !== null,
		wearsTag: tag?.identityGuildId === member.guild.id && tag.identityEnabled === true,
		accountMade: member.user.createdAt,
		joined: member.joinedAt,
	};
}

/** Messages by day, with those not written to the database yet, so somebody's latest one counts straight away. */
async function messageDays(guildId: string, userId: string, days: number, now: Date): Promise<Map<string, number>> {
	const waiting = activity.waiting(guildId, userId);
	const counted = new Map(await memberDays(guildId, userId, since(days, now)));
	for (const [day, messages] of waiting) counted.set(day, (counted.get(day) ?? 0) + messages);
	return counted;
}

async function economyFacts(
	guildId: string,
	userId: string,
	now: Date,
): Promise<Pick<EntrantFacts, "streak" | "quests" | "prestige" | "catches">> {
	const [account, tuning] = await Promise.all([lookAtAccount(guildId, userId), getTuning(guildId)]);
	// The same gap that `/daily` allows before it starts the streak again.
	const alive =
		account.lastDaily !== null && now.getTime() - account.lastDaily.getTime() < cooldownOf("daily", tuning) * 2;
	return {
		streak: alive ? account.dailyStreak : 0,
		quests: account.deeds?.quest ?? 0,
		prestige: account.prestige ?? 0,
		catches: CATCHES.filter(({ id }) => foundIn(account.catchLog, id) !== undefined).length,
	};
}

/** The last thing on somebody's record, leaving out a warning that staff have since removed. */
async function lastOnRecord(guildId: string, userId: string, from: Date): Promise<Date | null> {
	const [punished, warned] = await Promise.all([lastPunished(guildId, userId, from), getWarnings(guildId, userId)]);
	const times = [
		...(punished === null ? [] : [punished]),
		...(warned?.warnings ?? []).map((warning) => warning.timestamp),
	];
	return times.length === 0 ? null : new Date(Math.max(...times.map((at) => at.getTime())));
}

const NOTHING_READ = {
	level: 0,
	days: new Map<string, number>(),
	invited: 0,
	streak: 0,
	quests: 0,
	prestige: 0,
	catches: 0,
	lastWin: null,
	lastPunished: null,
} as const;

async function readFacts(giveaway: StoredGiveaway, member: GuildMember, now: Date): Promise<EntrantFacts> {
	const { guildId } = giveaway;
	const userId = member.id;
	const kinds = giveaway.requirements.map(({ kind }) => kind);
	const asks = (...wanted: RequirementKind[]): boolean => kinds.some((kind) => wanted.includes(kind));
	const ago = (wanted: RequirementKind): Date => {
		const asked = giveaway.requirements.find(({ kind }) => kind === wanted);
		return after(now, asked !== undefined && "count" in asked ? -asked.count : 0);
	};
	const window = Math.max(1, ...giveaway.requirements.map((entry) => ("days" in entry ? entry.days : 1)));

	const [level, days, invited, economy, lastWin, punished] = await Promise.all([
		asks("level") ? getUserLevel(guildId, userId) : null,
		asks("messages", "activeDays") ? messageDays(guildId, userId, window, now) : new Map<string, number>(),
		asks("invites") ? standingOf(guildId, userId) : null,
		asks(...ECONOMY_KINDS) ? economyFacts(guildId, userId, now) : null,
		asks("noWin") ? lastWinOf(guildId, userId, ago("noWin"), giveaway.id) : null,
		asks("cleanRecord") ? lastOnRecord(guildId, userId, ago("cleanRecord")) : null,
	]);

	return {
		now,
		...memberFacts(member),
		...NOTHING_READ,
		level: level?.level ?? 0,
		days,
		invited: invited === null ? 0 : invited.joins - invited.left,
		...economy,
		lastWin,
		lastPunished: punished,
	};
}

/** `ask` when everything but the answer to its question is there. */
export type EntryVerdict = "in" | "ask" | "short";

/** Somebody held back by an excluding requirement is never let in by another one. */
export function judge(progress: readonly RequirementProgress[], any: boolean): EntryVerdict {
	const entries = progress.map(({ requirement }) => requirement);
	const split = splitRequirements(entries, any);
	const met = ({ kind }: GiveawayRequirement): boolean =>
		progress.some((entry) => entry.requirement.kind === kind && entry.met);
	const answerable = ({ kind }: GiveawayRequirement): boolean => kind === "question";

	if (!split.always.every(met)) return "short";
	if (split.any ? split.needed.some(met) : split.needed.every(met)) return "in";
	const withAnswer = (entry: GiveawayRequirement): boolean => met(entry) || answerable(entry);
	return (split.any ? split.needed.some(withAnswer) : split.needed.every(withAnswer)) ? "ask" : "short";
}

/** What of the requirements somebody was let in under they could still lose before the draw. */
export function heldTo(progress: readonly RequirementProgress[], any: boolean): EntryHeld | null {
	const split = splitRequirements(
		progress.map(({ requirement }) => requirement),
		any,
	);
	const metKinds = progress.filter(({ met }) => met).map(({ requirement }) => requirement.kind);
	const needed = split.needed.filter(({ kind }) => metKinds.includes(kind));
	// Anything they met that cannot be lost is enough for good when any one will do.
	const free = split.any && needed.some(({ kind }) => !isLasting(kind));
	const requirements = [...(free ? [] : needed), ...split.always].filter(({ kind }) => isLasting(kind));
	return requirements.length === 0 ? null : { requirements, any: split.any };
}

/**
 * Whether an entrant still holds their place. Only what the giveaway still asks counts, as it is now or as it was when
 * they entered, so a change staff make never takes a place away from somebody who was told they are in.
 */
export function keepsPlace(
	held: EntryHeld,
	current: Pick<StoredGiveaway, "requirements">,
	member: GuildMember,
	now: Date = new Date(),
): boolean {
	const facts = { ...NOTHING_READ, now, ...memberFacts(member) };
	// A role that is deleted, or a server that loses its tag, is no reason for everybody who had it to lose their place.
	const { roles, features } = member.guild;
	const gone = (entry: GiveawayRequirement): boolean =>
		"roleIds" in entry
			? entry.roleIds.some((roleId) => !roles.cache.has(roleId))
			: entry.kind === "serverTag" && !features.includes(GuildFeature.GuildTags);
	const keeps = (entry: GiveawayRequirement): boolean => {
		const today = current.requirements.find(({ kind }) => kind === entry.kind);
		if (today === undefined || gone(entry) || gone(today)) return true;
		return requirementProgress(today, facts).met || requirementProgress(entry, facts).met;
	};
	const always = held.requirements.filter(({ kind }) => isExcluding(kind) || !held.any);
	const needed = held.requirements.filter(({ kind }) => !isExcluding(kind) && held.any);
	return always.every(keeps) && (needed.length === 0 || needed.some(keeps));
}

export async function checkEntrant(
	giveaway: StoredGiveaway,
	member: GuildMember,
	now: Date = new Date(),
): Promise<RequirementProgress[]> {
	const check = async (who: GuildMember): Promise<RequirementProgress[]> => {
		const facts = await readFacts(giveaway, who, now);
		return giveaway.requirements.map((requirement) => requirementProgress(requirement, facts));
	};
	const progress = await check(member);
	// Discord does not always send a tag put on a moment ago, so a missing one is asked for before it is believed.
	const untagged = progress.some(({ requirement, met }) => requirement.kind === "serverTag" && !met);
	return untagged ? check(await member.guild.members.fetch({ user: member.id, force: true })) : progress;
}

const OFF: Partial<Record<RequirementKind, string>> = {
	level: "Levelling is off in this server, so nobody could reach a level. Turn it on with `/levelling setup` first.",
	invites:
		"Invite tracking is off in this server, so I cannot tell who invited whom. Turn it on with `/invites settings` first.",
};

/** Kinds nobody here could meet, because the part of the bot behind them is off. */
export async function unavailableKinds(client: TestifyClient, guildId: string): Promise<RequirementKind[]> {
	const [levels, invites] = await Promise.all([getLevelSettings(guildId), getInviteSettings(guildId)]);
	const off = (kind: RequirementKind): boolean => {
		if (ECONOMY_KINDS.includes(kind)) return client.featuresOff.has("economy");
		if (kind === "level") return client.featuresOff.has("levelling") || !normaliseSettings(levels).enabled;
		if (kind === "invites") return client.featuresOff.has("invites") || invites?.enabled !== true;
		return false;
	};
	return REQUIREMENT_KINDS.filter(off);
}

/** Refuses what nobody could meet, leaving alone what was already asked before this change. */
export async function requireMeetable(
	client: TestifyClient,
	guild: Guild,
	next: readonly GiveawayRequirement[],
	before: readonly GiveawayRequirement[] = [],
): Promise<void> {
	const kept = new Set(before.map((entry) => JSON.stringify(entry)));
	const fresh = next.filter((entry) => !kept.has(JSON.stringify(entry)));
	if (fresh.length === 0) return;

	const unavailable = await unavailableKinds(client, guild.id);
	const blocked = fresh.find(({ kind }) => unavailable.includes(kind));
	if (blocked !== undefined) {
		throw new UserFacingError(OFF[blocked.kind] ?? "The economy is switched off on this bot.");
	}
	for (const entry of fresh) {
		if (!("roleIds" in entry)) continue;
		if (entry.roleIds.includes(guild.id)) {
			throw new UserFacingError("Everybody has the everyone role, so pick another one.");
		}
		if (entry.roleIds.some((roleId) => !guild.roles.cache.has(roleId))) {
			throw new UserFacingError("One of those roles has been deleted. Pick the roles again.");
		}
	}
}
