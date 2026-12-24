import {
	type APIEmbedField,
	DiscordAPIError,
	type EmbedBuilder,
	type Guild,
	type GuildMember,
	RESTJSONErrorCodes,
	type User,
} from "discord.js";
import type { IconName } from "@config/icons";
import { strings } from "@config/strings";
import { asMember, type CommandInput } from "@core/command";
import { UserFacingError } from "@core/errors";
import { embed } from "@lib/discord/embeds.util";
import { blockquote, escapeMarkdown, formatDurationLong, truncate } from "@lib/format/format.util";
import { type DmOutcome, type MemberBlock } from "@testify/shared";

/** Discord refuses the whole action when its audit log reason passes 512 characters. */
const AUDIT_REASON_MAX = 512;

export function auditReason(text: string): string {
	return truncate(text, AUDIT_REASON_MAX);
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

/** Sends a member news of an action, and says why it did not arrive when it did not. */
export async function sendNotice(user: Pick<User, "send">, builder: EmbedBuilder): Promise<DmOutcome> {
	try {
		await user.send({ embeds: [builder] });
		return "sent";
	} catch (error) {
		// 50007: DMs off for this server, the bot blocked, or no server shared any more.
		const closed = error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.CannotSendMessagesToThisUser;
		return closed ? "closed" : "failed";
	}
}

/** Something worth saying about an action, such as how long it lasts. */
interface Detail {
	name: string;
	value: string;
}

/** Longer than this and a value wraps to pieces in a column, so it takes the whole width. */
const COLUMN_FITS = 40;

/** The one order a staff record keeps: who, then the reason quoted, then what came of it. Labels sit above their values, so staff find each in the same place. */
export function recordFields(who: readonly Detail[], reason: string, outcome: readonly Detail[] = []): APIEmbedField[] {
	const columns = (details: readonly Detail[]): APIEmbedField[] =>
		details.map((detail) => ({ ...detail, inline: detail.value.length <= COLUMN_FITS }));
	return [
		...who.map((detail) => ({ ...detail, inline: true })),
		{ name: "Reason", value: blockquote(reason) },
		...columns(outcome),
	];
}

/** Somebody as a mention with the name beneath it, which still reads once they have left. */
export function personText(id: string, username: string): string {
	return `<@${id}>\n${escapeMarkdown(username)}`;
}

export function actionEmbed(options: {
	action: string;
	icon: IconName;
	guild: Guild;
	target: User;
	moderator: User;
	reason: string;
	extra?: Detail[];
}): EmbedBuilder {
	return embed({
		category: "moderation",
		icon: options.icon,
		title: options.action,
		fields: recordFields(
			[
				{ name: "Member", value: personText(options.target.id, options.target.username) },
				{ name: "Moderator", value: personText(options.moderator.id, options.moderator.username) },
			],
			options.reason,
			options.extra,
		),
		thumbnail: options.target.displayAvatarURL(),
		footer: `Member ID ${options.target.id}`,
	});
}

/** What `/mute` and the Time out action answer with. */
export function timedOutEmbed(options: {
	guild: Guild;
	target: User;
	moderator: User;
	reason: string;
	durationMs: number;
	dm: DmOutcome;
}): EmbedBuilder {
	return actionEmbed({
		action: "Member timed out",
		icon: "shield",
		guild: options.guild,
		target: options.target,
		moderator: options.moderator,
		reason: options.reason,
		extra: [
			{ name: "For", value: formatDurationLong(options.durationMs) },
			{ name: "Told by DM", value: dmOutcomeText(options.dm) },
		],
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
		footer?: string;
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
		footer: options.footer ?? options.guild.name,
	});
}
