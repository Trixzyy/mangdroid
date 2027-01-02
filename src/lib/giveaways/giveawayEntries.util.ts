import { DiscordAPIError, type Guild, type GuildMember, RESTJSONErrorCodes, Routes } from "discord.js";
import { type TestifyClient } from "@core/client";
import { toError, UserFacingError } from "@core/errors";
import { withGuildTheme } from "@core/theme";
import { type EntryHeld } from "@database/models/giveaway.schema";
import {
	addGiveawayEntry,
	countEntries,
	findGiveaway,
	hasEntered,
	markPostRedrawn,
	removeGiveawayEntry,
	type StoredGiveaway,
} from "@database/repositories/giveawayRepository";
import { redrawOnce } from "@lib/discord/redrawOnce.util";
import { giveawayPost } from "@lib/giveaways/giveawayPost.util";
import { alreadyOwns } from "@lib/giveaways/giveawayPrizes.util";
import { dropReaction } from "@lib/giveaways/giveawayReactions.util";
import { checkEntrant, heldTo, judge, type RequirementProgress } from "@lib/giveaways/giveawayRequirements.util";
import { GIVEAWAY_TIMING } from "@lib/giveaways/giveaways.constants";
import { TimedCache } from "@lib/infra/timedCache.util";
import { isRightAnswer, type QuestionRequirement } from "@testify/shared";

/** Entering and leaving, and the count on the post that follows a few seconds behind. */

/** A crowd pressing at once shares one read of the giveaway instead of asking for it each. */
const recent = new TimedCache<StoredGiveaway | null>(GIVEAWAY_TIMING.readMs, 200);

/** Who has just answered a question wrongly, by server, giveaway and person, so nobody can guess their way through. */
const wrongAnswers = new TimedCache<true>(GIVEAWAY_TIMING.wrongAnswerMs, 10_000);

export function clearRecentGiveaways(): void {
	recent.clear();
	wrongAnswers.clear();
}

export function isOpen(giveaway: StoredGiveaway, now: Date = new Date()): boolean {
	return giveaway.status === "running" && giveaway.endAt !== null && giveaway.endAt > now;
}

type EntryOutcome =
	| { kind: "gone" }
	| { kind: "closed" }
	| { kind: "owned" }
	/** Does not meet what it asks yet. */
	| { kind: "short"; giveaway: StoredGiveaway; progress: RequirementProgress[] }
	/** Only the answer to its question is missing. */
	| { kind: "ask"; giveaway: StoredGiveaway; question: QuestionRequirement }
	| { kind: "wrong" }
	/** Answered wrongly a moment ago, so this try was not looked at. */
	| { kind: "wait" }
	| { kind: "already" | "left"; giveaway: StoredGiveaway }
	| { kind: "entered"; giveaway: StoredGiveaway; held: EntryHeld | null };

function closedOrGone(
	client: TestifyClient,
	guildId: string,
	id: string,
	giveaway: StoredGiveaway | null,
): EntryOutcome {
	if (giveaway === null) return { kind: "gone" };
	// Its post still offers a button, so it missed being redrawn when it ended.
	refreshSoon(client, guildId, id);
	return { kind: "closed" };
}

/**
 * Says "you are in" only once the entry is certain to be in the draw: it is stored first, then the giveaway is seen
 * still open, and the draw reads the entries only after it has closed.
 */
export async function enterGiveaway(
	client: TestifyClient,
	guildId: string,
	id: string,
	userId: string,
	entrant: { member?: GuildMember | null; answer?: string } = {},
): Promise<EntryOutcome> {
	const before = await recent.get(`${guildId}:${id}`, () => findGiveaway(guildId, id));
	if (before === null || !isOpen(before)) return closedOrGone(client, guildId, id, before);

	if (await alreadyOwns(guildId, userId, before.gift)) return { kind: "owned" };

	let held: EntryHeld | null = null;
	if (before.requirements.length > 0) {
		// Somebody already in is told so, whatever they meet by now.
		if (await hasEntered(id, userId)) return { kind: "already", giveaway: before };
		const checked = await checkRequirements(before, userId, entrant);
		if ("refused" in checked) return checked.refused;
		held = checked.held;
	}

	const added = await addGiveawayEntry(before, userId, held);
	const giveaway = await findGiveaway(guildId, id);
	if (giveaway === null) {
		await removeGiveawayEntry(id, userId);
		return { kind: "gone" };
	}
	if (!isOpen(giveaway)) return closedOrGone(client, guildId, id, giveaway);

	if (added) refreshSoon(client, guildId, id);
	return added ? { kind: "entered", giveaway, held } : { kind: "already", giveaway };
}

async function checkRequirements(
	giveaway: StoredGiveaway,
	userId: string,
	{ member = null, answer }: { member?: GuildMember | null; answer?: string },
): Promise<{ refused: EntryOutcome } | { held: EntryHeld | null }> {
	if (member === null) throw new UserFacingError("I could not look you up in this server. Try again in a moment.");

	const question = giveaway.requirements.find((entry) => entry.kind === "question");
	const progress = await checkEntrant(giveaway, member);
	const verdict = judge(progress, giveaway.anyRequirement);
	if (verdict === "short") return { refused: { kind: "short", giveaway, progress } };
	if (verdict === "in" || question === undefined) return { held: heldTo(progress, giveaway.anyRequirement) };

	const guess = `${giveaway.guildId}:${giveaway.id}:${userId}`;
	if (wrongAnswers.has(guess)) return { refused: { kind: "wait" } };
	if (answer === undefined) return { refused: { kind: "ask", giveaway, question } };
	if (!isRightAnswer(question, answer)) {
		await wrongAnswers.get(guess, () => Promise.resolve(true));
		return { refused: { kind: "wrong" } };
	}
	const answered = progress.map((entry) => (entry.requirement === question ? { ...entry, met: true } : entry));
	return { held: heldTo(answered, giveaway.anyRequirement) };
}

export async function leaveGiveaway(
	client: TestifyClient,
	guild: Guild,
	id: string,
	userId: string,
): Promise<{ outcome: EntryOutcome; reactionStays: boolean }> {
	const giveaway = await findGiveaway(guild.id, id);
	if (giveaway === null || !isOpen(giveaway)) {
		return { outcome: closedOrGone(client, guild.id, id, giveaway), reactionStays: false };
	}

	const reactionStays = giveaway.countsReactions && !(await dropReaction(guild, giveaway, userId));
	if (await removeGiveawayEntry(id, userId)) refreshSoon(client, guild.id, id);
	return { outcome: { kind: "left", giveaway }, reactionStays };
}

/** The first change starts a short wait, and everything that lands in it is shown by the one edit at its end. */
export function refreshSoon(client: TestifyClient, guildId: string, id: string): void {
	const timer = `giveaway-count:${id}`;
	if (client.timers.has(timer)) return;
	client.timers.after(timer, GIVEAWAY_TIMING.countEveryMs, () => refreshPost(client, guildId, id));
}

/** Draws the post from what is stored now. One edit at a time, so an older count can never land over the result. */
export async function refreshPost(client: TestifyClient, guildId: string, id: string): Promise<void> {
	await redrawOnce(`giveaway:${id}`, async () => {
		try {
			await withGuildTheme(guildId, () => editPost(client, guildId, id));
		} catch (error) {
			const deleted = error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownMessage;
			const context = { err: toError(error), guildId, giveaway: id };
			if (deleted) client.logger.debug(context, "[GIVEAWAY] A giveaway's post has been deleted.");
			else client.logger.warn(context, "[GIVEAWAY] Could not update a giveaway's post.");
		}
	});
}

async function editPost(client: TestifyClient, guildId: string, id: string): Promise<void> {
	const giveaway = await findGiveaway(guildId, id);
	if (typeof giveaway?.messageId !== "string") return;

	const post = giveawayPost(giveaway, await entriesOf(giveaway));
	if (giveaway.embedPost) {
		// Discord only turns an embed into this kind of message with the text null and the embeds an empty list, not null.
		await client.rest.patch(Routes.channelMessage(giveaway.channelId, giveaway.messageId), {
			body: {
				content: null,
				embeds: [],
				flags: post.flags,
				allowed_mentions: post.allowedMentions,
				components: post.components.map((part) => part.toJSON()),
			},
		});
		await markPostRedrawn(guildId, id);
		return;
	}

	const channel = await client.channels.fetch(giveaway.channelId);
	if (channel?.isTextBased() === true) await channel.messages.edit(giveaway.messageId, post);
}

export async function entriesOf(giveaway: StoredGiveaway): Promise<number> {
	return giveaway.entryCount ?? countEntries(giveaway.id);
}
