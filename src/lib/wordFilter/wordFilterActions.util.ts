import { type Guild, type GuildMember, type Message, PermissionFlagsBits, type User } from "discord.js";
import { botName } from "@core/brand";
import { type TestifyClient } from "@core/client";
import { icon } from "@core/emoji";
import { toError, UserFacingError } from "@core/errors";
import { getWordFilter, saveWordFilter } from "@database/repositories/wordFilterRepository";
import { recordAction } from "@lib/bot/shardlens.util";
import { missingToPost } from "@lib/discord/channels.util";
import { TIDY_AFTER_MS } from "@lib/discord/discord.constants";
import { embed } from "@lib/discord/embeds.util";
import { wordsIn } from "@lib/discord/forwards.util";
import { cleanupFooter } from "@lib/discord/tidyReply.util";
import { escapeMarkdown } from "@lib/format/format.util";
import { timeoutMember } from "@lib/moderation/sanctions.util";
import { issueWarning } from "@lib/moderation/warnActions.util";
import { customWordParts, redact, type WordMatch, WordMatcher } from "@lib/moderation/wordMatcher.util";
import { syncNativeRule } from "@lib/wordFilter/nativeRule.util";
import { MODERATED_NAME, TIER_LABELS } from "@lib/wordFilter/wordFilter.constants";
import {
	tierSettings,
	WORD_FILTER_LIMITS,
	WORD_TIERS,
	type WordFilterFields,
	type WordFilterNeed,
	type WordFilterPatch,
	type WordFilterSettings,
	type WordFilterTier,
} from "@testify/shared";

const matchers = new WeakMap<WordFilterFields, WordMatcher>();

/** One server's compiled lists, built once for each settings object the cache hands out. */
export function matcherOf(fields: WordFilterFields): WordMatcher {
	let matcher = matchers.get(fields);
	if (matcher === undefined) {
		matcher = new WordMatcher({
			tiers: WORD_TIERS.filter((tier) => fields[tier]),
			customWords: fields.customWords,
			allowWords: fields.allowWords,
		});
		matchers.set(fields, matcher);
	}
	return matcher;
}

/** Where the text was written and by whom, which decides the exemptions. */
export interface Writer {
	roleIds: readonly string[];
	/** The channel, and for a thread its parent too, so exempting a channel exempts its threads. */
	channelIds: readonly string[];
}

/** The switched-on tiers this writer is held to, for a message (`names` false) or a name. */
export function tiersFor(fields: WordFilterFields, writer: Writer, names = false): Set<WordFilterTier> {
	const exempt = (roleIds: readonly string[], channelIds: readonly string[]): boolean =>
		writer.roleIds.some((id) => roleIds.includes(id)) || writer.channelIds.some((id) => channelIds.includes(id));

	if (exempt(fields.exemptRoleIds, fields.exemptChannelIds)) return new Set();
	return new Set(
		WORD_TIERS.filter((tier) => {
			const settings = tierSettings(fields, tier);
			if (!settings.enabled || (names && !settings.names)) return false;
			return !exempt(settings.exemptRoleIds, settings.exemptChannelIds);
		}),
	);
}

const NEEDS: Record<WordFilterNeed, bigint> = {
	ManageMessages: PermissionFlagsBits.ManageMessages,
	ModerateMembers: PermissionFlagsBits.ModerateMembers,
	ManageNicknames: PermissionFlagsBits.ManageNicknames,
	ManageGuild: PermissionFlagsBits.ManageGuild,
};

/** Which permissions the switched-on tiers' actions need. */
export function needsOf(fields: WordFilterFields): WordFilterNeed[] {
	const needs = new Set<WordFilterNeed>();
	for (const tier of WORD_TIERS) {
		const settings = tierSettings(fields, tier);
		if (!settings.enabled) continue;
		if (settings.actions.includes("delete")) needs.add("ManageMessages");
		if (settings.timeoutMinutes !== null) needs.add("ModerateMembers");
		if (settings.names) needs.add("ManageNicknames");
	}
	if (fields.nativeSync && fields.slurs) needs.add("ManageGuild");
	return [...needs];
}

export async function readWordFilterSettings(guild: Guild): Promise<WordFilterSettings> {
	const fields = await getWordFilter(guild.id);
	const me = guild.members.me;
	const alert = fields.alertChannelId === null ? null : (guild.channels.cache.get(fields.alertChannelId) ?? null);

	return {
		...fields,
		botMissing: needsOf(fields).filter((need) => me?.permissions.has(NEEDS[need]) !== true),
		alertCanSend: fields.alertChannelId === null || (alert !== null && missingToPost(alert).length === 0),
	};
}

/** Cleans a typed list of words, drops repeats and blanks, and keeps the first spelling of each. */
export function wordList(words: readonly string[], max: number): string[] {
	const seen = new Set<string>();
	const kept: string[] = [];
	for (const raw of words) {
		const word = raw.trim();
		const parts = customWordParts(word);
		const key = parts.join(" ");
		if (parts.join("").length < WORD_FILTER_LIMITS.minWordLength || seen.has(key)) continue;
		seen.add(key);
		kept.push(word.slice(0, WORD_FILTER_LIMITS.maxWordLength));
	}
	return kept.slice(0, max);
}

/** The settings the AutoMod copy is built from, so changing any of them brings it back in step. */
const NATIVE_INPUTS = [
	"nativeSync",
	"slurs",
	"allowWords",
	"exemptRoleIds",
	"exemptChannelIds",
	"slursExemptRoleIds",
	"slursExemptChannelIds",
] as const satisfies readonly (keyof WordFilterPatch)[];

/** The one write, shared by the panel and the dashboard. */
export async function applyWordFilterSettings(
	guild: Guild,
	patch: WordFilterPatch,
	updatedBy: string | null,
): Promise<WordFilterSettings> {
	const cleaned: WordFilterPatch = { ...patch };
	if (patch.customWords !== undefined)
		cleaned.customWords = wordList(patch.customWords, WORD_FILTER_LIMITS.maxCustomWords);
	if (patch.allowWords !== undefined) cleaned.allowWords = wordList(patch.allowWords, WORD_FILTER_LIMITS.maxAllowWords);
	await saveWordFilter(guild.id, cleaned, updatedBy);

	if (NATIVE_INPUTS.some((key) => patch[key] !== undefined)) {
		const outcome = await syncNativeRule(guild, await getWordFilter(guild.id));
		if (outcome === "refused" && patch.nativeSync === true) {
			await saveWordFilter(guild.id, { nativeSync: false }, updatedBy);
			throw new UserFacingError(
				"Discord refused the AutoMod rule, often because the server already has six keyword rules. The word filter itself still works.",
			);
		}
	}
	return readWordFilterSettings(guild);
}

/** The words a list is typed as in a form: one per line, or separated by commas. */
export function parseWordList(text: string): string[] {
	return text
		.split(/[\n,]+/)
		.map((word) => word.trim())
		.filter((word) => word !== "");
}

/** Members warned recently, keyed `guildId:userId:tier`, so a burst of messages costs one warning. */
const warnedAt = new Map<string, number>();
const MAX_WARNED = 10_000;

export function resetWordFilterWarnings(): void {
	warnedAt.clear();
}

function mayWarn(guildId: string, userId: string, tier: WordFilterTier, now = Date.now()): boolean {
	const key = `${guildId}:${userId}:${tier}`;
	const last = warnedAt.get(key);
	if (last !== undefined && now - last < WORD_FILTER_LIMITS.warnEverySeconds * 1_000) return false;
	if (warnedAt.size >= MAX_WARNED) warnedAt.clear();
	warnedAt.set(key, now);
	return true;
}

/** What happened, in the order it was tried, for the alert. */
type Outcome =
	"deleted" | "notDeleted" | "warned" | "warnSkipped" | "timedOut" | "notTimedOut" | "renamed" | "notRenamed";

const outcomeText = (): Record<Outcome, string> => ({
	deleted: "Message deleted",
	notDeleted: `${icon("warning")} Could not delete the message`,
	warned: "Warned",
	warnSkipped: "Already warned in the last minute",
	timedOut: "Timed out",
	notTimedOut: `${icon("warning")} Could not time them out`,
	renamed: `Renamed to “${MODERATED_NAME}”`,
	notRenamed: `${icon("warning")} Could not change their nickname`,
});

export function filterReason(match: WordMatch): string {
	return `Word filter: ${TIER_LABELS[match.tier]} (${redact(match.word)})`;
}

/** The staff alert: who, where, which tier and the word redacted; it quotes nothing and pings nobody. */
export function wordFilterAlert(options: {
	user: Pick<User, "id" | "username">;
	where: string;
	match: WordMatch;
	outcomes: readonly Outcome[];
}): { embeds: ReturnType<typeof embed>[]; allowedMentions: { parse: [] } } {
	return {
		embeds: [
			embed({
				category: "moderation",
				icon: "shield",
				title: "Word filter",
				description: `<@${options.user.id}> (${escapeMarkdown(options.user.username)}) ${options.where}`,
				fields: [
					{ name: "List", value: TIER_LABELS[options.match.tier], inline: true },
					{ name: "Matched", value: `\`${redact(options.match.word)}\``, inline: true },
					{
						name: "Done",
						value:
							options.outcomes.length === 0 ? "Nothing" : options.outcomes.map((key) => outcomeText()[key]).join("\n"),
					},
				],
			}),
		],
		allowedMentions: { parse: [] },
	};
}

async function sendAlert(
	guild: Guild,
	fields: WordFilterFields,
	alert: ReturnType<typeof wordFilterAlert>,
): Promise<void> {
	if (fields.alertChannelId === null) return;
	const channel = guild.channels.cache.get(fields.alertChannelId);
	if (channel === undefined || !channel.isSendable() || missingToPost(channel).length > 0) return;
	await channel.send(alert);
}

function moderatorOf(client: TestifyClient): { id: string; name: string } {
	return { id: client.user?.id ?? "0", name: botName() };
}

function writerOf(member: GuildMember, channel: { id: string; parentId?: string | null } | null): Writer {
	return {
		roleIds: [...member.roles.cache.keys()],
		channelIds: channel === null ? [] : [channel.id, ...(channel.parentId ? [channel.parentId] : [])],
	};
}

function bypasses(member: GuildMember): boolean {
	return member.permissions.has(PermissionFlagsBits.ManageGuild) || member.user.bot;
}

/** Checks a message (or an edit) and carries out its tier's actions; true when the message was deleted. */
export async function filterMessage(message: Message, client: TestifyClient): Promise<boolean> {
	if (!message.inGuild() || message.author.bot) return false;
	const words = wordsIn(message);
	if (words === "") return false;
	const member = message.member ?? (await message.guild.members.fetch(message.author.id).catch(() => null));
	if (member === null || bypasses(member)) return false;

	const fields = await getWordFilter(message.guild.id);
	const tiers = tiersFor(fields, writerOf(member, message.channel));
	if (tiers.size === 0) return false;

	const match = matcherOf(fields).find(words, tiers);
	if (match === null) return false;

	const settings = tierSettings(fields, match.tier);
	const outcomes: Outcome[] = [];
	const guild = message.guild;
	const logger = client.logger;
	let deleted = false;

	if (settings.actions.includes("delete")) {
		deleted = await message.delete().then(
			() => true,
			() => false,
		);
		outcomes.push(deleted ? "deleted" : "notDeleted");
	}

	if (settings.actions.includes("warn")) {
		if (mayWarn(guild.id, member.id, match.tier)) {
			try {
				await issueWarning({
					guild,
					user: message.author,
					member,
					moderator: { id: client.user?.id ?? "0", tag: botName() },
					reason: filterReason(match),
				});
				outcomes.push("warned");
			} catch (error) {
				logger.warn({ err: toError(error), guildId: guild.id }, "[WORD_FILTER] A warning could not be recorded.");
			}
		} else {
			outcomes.push("warnSkipped");
		}
	}

	if (settings.timeoutMinutes !== null) {
		const ok = await timeoutMember(
			guild,
			member,
			moderatorOf(client),
			settings.timeoutMinutes * 60_000,
			filterReason(match),
		).then(
			() => true,
			() => false,
		);
		outcomes.push(ok ? "timedOut" : "notTimedOut");
	}

	recordAction(client, "word_filtered", guild.id);

	if (settings.actions.includes("alert")) {
		const where = deleted ? `in <#${message.channelId}>` : `in ${message.url}`;
		await sendAlert(guild, fields, wordFilterAlert({ user: message.author, where, match, outcomes })).catch(
			(error: unknown) => logger.debug({ err: toError(error) }, "[WORD_FILTER] The alert could not be posted."),
		);
	}

	if (deleted && message.channel.isSendable()) {
		const notice = await message.channel
			.send({
				content: `${message.author.toString()}, your message was removed by this server's word filter.\n-# ${cleanupFooter()}`,
				allowedMentions: { users: [message.author.id] },
			})
			.catch(() => null);
		if (notice !== null)
			client.timers.after(`tidy:${notice.id}`, TIDY_AFTER_MS, async () =>
				notice.delete().then(
					() => undefined,
					() => undefined,
				),
			);
	}

	logger.debug({ guildId: guild.id, tier: match.tier }, "[WORD_FILTER] Caught a message.");
	return deleted;
}

/** The names a member is shown by, nickname first. */
function namesOf(member: GuildMember): string[] {
	return [member.nickname, member.user.globalName, member.user.username].filter(
		(name): name is string => typeof name === "string" && name !== "",
	);
}

/** Checks a member's names; a caught one becomes `MODERATED_NAME` where the bot may rename them, and staff are told. */
export async function filterName(member: GuildMember, client: TestifyClient): Promise<WordMatch | null> {
	if (bypasses(member) || member.id === member.guild.ownerId) return null;

	const fields = await getWordFilter(member.guild.id);
	const tiers = tiersFor(fields, writerOf(member, null), true);
	if (tiers.size === 0) return null;

	const matcher = matcherOf(fields);
	const match = namesOf(member)
		.map((name) => (name === MODERATED_NAME ? null : matcher.find(name, tiers)))
		.find((found) => found !== null);
	if (match === undefined) return null;

	const me = member.guild.members.me;
	const canRename = me?.permissions.has(PermissionFlagsBits.ManageNicknames) === true && member.manageable;
	const renamed =
		canRename &&
		(await member.setNickname(MODERATED_NAME, filterReason(match)).then(
			() => true,
			() => false,
		));

	recordAction(client, "word_filtered", member.guild.id);

	if (tierSettings(fields, match.tier).actions.includes("alert")) {
		await sendAlert(
			member.guild,
			fields,
			wordFilterAlert({
				user: member.user,
				where: "has a name the word filter caught",
				match,
				outcomes: [renamed ? "renamed" : "notRenamed"],
			}),
		).catch((error: unknown) =>
			client.logger.debug({ err: toError(error) }, "[WORD_FILTER] The alert could not be posted."),
		);
	}
	return match;
}

/** True when one of the names a member is shown by changed, so an unrelated update is not checked again. */
export function namesChanged(
	before: GuildMember | { nickname: string | null; user: User },
	after: GuildMember,
): boolean {
	return (
		before.nickname !== after.nickname ||
		before.user.globalName !== after.user.globalName ||
		before.user.username !== after.user.username
	);
}
