import {
	type APIEmbedField,
	DiscordAPIError,
	type EmbedBuilder,
	type Guild,
	type GuildMember,
	type Message,
	RESTJSONErrorCodes,
	type User,
} from "discord.js";
import type { IconName } from "@config/icons";
import { strings } from "@config/strings";
import { asMember, type CommandInput, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { embed } from "@lib/discord/embeds.util";
import { blockquote, discordTime, escapeMarkdown, formatDurationLong, truncate } from "@lib/format/format.util";
import { type DmOutcome, type MemberBlock } from "@testify/shared";

/** Discord refuses the whole action when its audit log reason passes 512 characters. */
const AUDIT_REASON_MAX = 512;

export function auditReason(text: string): string {
	return truncate(text, AUDIT_REASON_MAX);
}

/** Null for an answer that means there is nothing there. Any other error is thrown, since a guess bans or frees. */
export async function unlessUnknown<T>(work: Promise<T>, ...codes: number[]): Promise<T | null> {
	return work.catch((error: unknown) => {
		if (error instanceof DiscordAPIError && codes.includes(Number(error.code))) return null;
		throw error;
	});
}

/** Null only when Discord says they are not here: a failed lookup read that way would skip every check on their roles. */
export async function memberIn(guild: Guild, userId: string, force = false): Promise<GuildMember | null> {
	return unlessUnknown(
		guild.members.fetch(force ? { user: userId, force } : userId),
		RESTJSONErrorCodes.UnknownMember,
		RESTJSONErrorCodes.UnknownUser,
		// What a number too large to be an ID is answered with.
		RESTJSONErrorCodes.InvalidFormBodyOrContentType,
	);
}

/** Why this moderator may not act on this target, as a code, or null; every surface asks here. */
export function moderationBlock(moderator: GuildMember, target: GuildMember, botId?: string): MemberBlock | null {
	const guild = target.guild;

	if (target.id === moderator.id) return "you";
	// The id is passed rather than read off `members.me`, which is null when the bot's own member is uncached.
	if (target.id === (botId ?? guild.members.me?.id)) return "bot";
	if (target.id === guild.ownerId) return "owner";

	if (moderator.id !== guild.ownerId && moderator.roles.highest.position <= target.roles.highest.position) {
		return "outranked";
	}

	const me = guild.members.me;
	if (me && me.roles.highest.position <= target.roles.highest.position) return "botOutranked";

	return null;
}

const BLOCK_TEXT: Record<MemberBlock, string> = {
	you: strings.moderation.selfTarget,
	bot: strings.moderation.botTarget,
	owner: "You cannot moderate the server owner.",
	outranked: strings.moderation.hierarchyUser,
	botOutranked: strings.moderation.hierarchyBot,
	notMember: "Only somebody in this server can moderate its members.",
};

export function blockText(block: MemberBlock): string {
	return BLOCK_TEXT[block];
}

export function moderationProblem(moderator: GuildMember, target: GuildMember, botId?: string): string | null {
	const block = moderationBlock(moderator, target, botId);
	return block === null ? null : BLOCK_TEXT[block];
}

export function assertModeratable(ctx: CommandInput, target: GuildMember): void {
	const problem = moderationProblem(asMember(ctx), target, ctx.client.user?.id);
	if (problem !== null) throw new UserFacingError(problem);
}

export async function memberToModerate(ctx: CommandInput, userId: string): Promise<GuildMember> {
	const member = await memberIn(inGuild(ctx), userId);
	if (member === null) throw new UserFacingError(strings.moderation.memberNotFound);

	assertModeratable(ctx, member);
	return member;
}

/** A timeout that has run out stays on the member until Discord next says otherwise, so the time decides. */
export function timedOutUntil(member: GuildMember | null, now = Date.now()): string | null {
	const until = member?.communicationDisabledUntilTimestamp ?? null;
	return until !== null && until > now ? new Date(until).toISOString() : null;
}

/** What the moderator reads about the member's direct message, on the case and on the command's answer. */
export function dmOutcomeText(dm: DmOutcome): string {
	switch (dm) {
		case "sent":
			return "Yes";
		case "closed":
			return "No: their direct messages are closed to the bot";
		case "notMember":
			return "No: they are not in the server";
		case "failed":
			return "No: Discord did not deliver it";
	}
}

/** Sends a member news of an action, and says why it did not arrive when it did not; the message is there to take back. */
export async function deliverNotice(
	user: Pick<User, "send">,
	builder: EmbedBuilder,
): Promise<{ dm: DmOutcome; message: Message | null }> {
	try {
		return { dm: "sent", message: await user.send({ embeds: [builder] }) };
	} catch (error) {
		// 50007: DMs off for this server, the bot blocked, or no server shared any more.
		const closed = error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.CannotSendMessagesToThisUser;
		return { dm: closed ? "closed" : "failed", message: null };
	}
}

export async function sendNotice(user: Pick<User, "send">, builder: EmbedBuilder): Promise<DmOutcome> {
	return (await deliverNotice(user, builder)).dm;
}

/** Something worth saying about an action, such as how long it lasts. */
interface Detail {
	name: string;
	value: string;
}

export function lengthFields(durationMs: number, endsAt: Date): Detail[] {
	return [
		{ name: "For", value: formatDurationLong(durationMs) },
		{ name: "Ends", value: discordTime(endsAt, "R") },
	];
}

/** Longer than this and a value wraps to pieces in a column, so it takes the whole width. */
const COLUMN_FITS = 40;

/** The one order a staff record keeps: a row of short facts, the reason quoted, then what came of it. A fact too long for the row moves below the reason. */
export function recordFields(row: readonly Detail[], reason: string, outcome: readonly Detail[] = []): APIEmbedField[] {
	const fits = ({ value }: Detail): boolean => value.length <= COLUMN_FITS;
	const below = [...row.filter((detail) => !fits(detail)), ...outcome];
	return [
		...row.filter(fits).map((detail) => ({ ...detail, inline: true })),
		{ name: "Reason", value: blockquote(reason) },
		...below.map((detail) => ({ ...detail, inline: fits(detail) })),
	];
}

/** Who a staff record is about, on a line of its own above the rest; their ID goes in the footer. */
export function memberField(id: string, username: string): APIEmbedField {
	return { name: "Member", value: `<@${id}> · ${escapeMarkdown(username)}` };
}

/** Somebody as a mention with the name beneath it, which still reads once they have left. */
export function mentionedPerson(id: string, username: string): string {
	return `<@${id}>\n${escapeMarkdown(username)}`;
}

export function actionEmbed(options: {
	action: string;
	icon: IconName;
	target: User;
	moderator: User;
	reason: string;
	/** Null when the case could not be written, which never undoes the action. */
	caseNumber?: number | null;
	dm?: DmOutcome;
	extra?: Detail[];
}): EmbedBuilder {
	return embed({
		category: "moderation",
		icon: options.icon,
		title: options.action,
		fields: [
			memberField(options.target.id, options.target.username),
			...recordFields(
				[
					{ name: "Moderator", value: mentionedPerson(options.moderator.id, options.moderator.username) },
					...(options.extra ?? []),
					...(options.dm === undefined ? [] : [{ name: "Told by DM", value: dmOutcomeText(options.dm) }]),
				],
				options.reason,
			),
		],
		thumbnail: options.target.displayAvatarURL(),
		footer: [
			`Member ID ${options.target.id}`,
			...(options.caseNumber === undefined || options.caseNumber === null
				? []
				: [`Case ${String(options.caseNumber)}`]),
		].join(" · "),
	});
}

/** `action` reads after "You were"; `headline` is a whole title, for news that is not something done to them. */
export function dmEmbed(
	options: ({ action: string } | { headline: string }) & {
		icon: IconName;
		guild: Guild;
		moderator: Pick<User, "username">;
		reason: string;
		extra?: Detail[];
	},
): EmbedBuilder {
	return embed({
		category: "moderation",
		icon: options.icon,
		title: "headline" in options ? options.headline : `You were ${options.action}`,
		fields: recordFields(
			[
				{ name: "Server", value: escapeMarkdown(options.guild.name) },
				{ name: "Moderator", value: escapeMarkdown(options.moderator.username) },
			],
			options.reason,
			options.extra,
		),
		footer: options.guild.name,
	});
}
