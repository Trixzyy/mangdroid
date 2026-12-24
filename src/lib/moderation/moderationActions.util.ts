import {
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
import { escapeMarkdown, formatDurationLong, truncate } from "@lib/format/format.util";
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

/** Best-effort DM to the target. */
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

export function actionEmbed(options: {
	action: string;
	icon: IconName;
	guild: Guild;
	target: User;
	moderator: User;
	reason: string;
	extra?: { name: string; value: string; inline?: boolean }[];
}): EmbedBuilder {
	return embed({
		category: "moderation",
		icon: options.icon,
		title: options.action,
		fields: [
			{ name: "User", value: `${options.target} (\`${options.target.id}\`)`, inline: true },
			{ name: "Moderator", value: `${options.moderator}`, inline: true },
			{ name: "Reason", value: options.reason },
			...(options.extra ?? []),
		],
		thumbnail: options.target.displayAvatarURL(),
		footer: options.guild.name,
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
			{ name: "Duration", value: formatDurationLong(options.durationMs), inline: true },
			{ name: "Notified", value: dmOutcomeText(options.dm), inline: true },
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
		extra?: { name: string; value: string; inline?: boolean }[];
	},
): EmbedBuilder {
	return embed({
		category: "moderation",
		icon: options.icon,
		title: "headline" in options ? options.headline : `You were ${options.action}`,
		fields: [
			{ name: "Server", value: escapeMarkdown(options.guild.name), inline: true },
			{ name: "Moderator", value: escapeMarkdown(options.moderator.username), inline: true },
			{ name: "Reason", value: options.reason },
			...(options.extra ?? []),
		],
		footer: options.guild.name,
	});
}
