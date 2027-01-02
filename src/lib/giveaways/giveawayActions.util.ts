import { type Guild } from "discord.js";
import { type TestifyClient } from "@core/client";
import { toError, UserFacingError } from "@core/errors";
import {
	changeRunning,
	changeScheduled,
	countEntriesOf,
	countOpenGiveaways,
	createGiveaway,
	findGiveaway,
	findGiveawayByMessage,
	listGuildGiveaways,
	removeGiveaway,
	type StoredGiveaway,
} from "@database/repositories/giveawayRepository";
import { requireSendable } from "@lib/discord/channelPick.util";
import { giftName, giftShown } from "@lib/economy/gifts.util";
import { parseDuration } from "@lib/format/duration.util";
import { problemText } from "@lib/format/problemText.util";
import { refreshPost } from "@lib/giveaways/giveawayEntries.util";
import { requireMeetable } from "@lib/giveaways/giveawayRequirements.util";
import { drawNow, postGiveaway, redrawWinners } from "@lib/giveaways/giveawayRun.util";
import { GIVEAWAY_TIMING } from "@lib/giveaways/giveaways.constants";
import {
	containsMarkup,
	GIVEAWAY_LIMITS,
	type Gift,
	giveawayLengthProblem,
	type GiveawayRequirement,
	giveawayRequirements,
	type GiveawayRow,
	giveawayStartProblem,
	giveawayTextProblem,
	type Problem,
	requirementsProblem,
	sanitiseLine,
	sanitiseText,
} from "@testify/shared";

/** What staff do to a giveaway: the one path the command, its panel and the dashboard take. */

const GONE = "There is no giveaway like that in this server. It may have been deleted.";
const TOO_LATE = "That giveaway has just ended, so it can no longer be changed.";
const MAY_NOT_GIVE = "You need the Administrator permission to give out anything from the economy, as with `/give`.";
const REACTIONS_COUNT =
	"That giveaway still counts the reactions on its post, which I cannot check. Start a new one to have requirements.";
const STARTED = "That giveaway has just started. Open it again to change it.";

function refuse(blocked: Problem | null): void {
	if (blocked !== null) throw new UserFacingError(problemText(blocked));
}

/** Whether the person behind a change may give out what the economy sells, which `/give` asks Administrator for. */
interface Giver {
	mayGive: boolean;
}

function requireGiver({ mayGive }: Giver, gift: Gift | null): void {
	if (gift !== null && !mayGive) throw new UserFacingError(MAY_NOT_GIVE);
}

interface Words {
	prize: string;
	description: string;
	winnerCount: number;
}

function checkedWords(words: Words): Words {
	const clean = { ...words, prize: sanitiseLine(words.prize), description: sanitiseText(words.description) };
	refuse(giveawayTextProblem(clean));
	if (containsMarkup(clean.prize) || containsMarkup(clean.description)) {
		throw new UserFacingError("Leave HTML tags out of the prize and the details.");
	}
	return clean;
}

/** As they are stored: a question typed on Discord is cleaned and bounded just as one from the dashboard is. */
async function checkedRequirements(
	client: TestifyClient,
	guild: Guild,
	next: readonly GiveawayRequirement[],
	before: readonly GiveawayRequirement[] = [],
): Promise<GiveawayRequirement[]> {
	refuse(requirementsProblem(next));
	const parsed = giveawayRequirements.safeParse(next);
	if (!parsed.success) throw new UserFacingError("Leave HTML tags out of the question and its answers.");
	await requireMeetable(client, guild, parsed.data, before);
	return parsed.data;
}

export async function requireGiveaway(guildId: string, id: string): Promise<StoredGiveaway> {
	const giveaway = await findGiveaway(guildId, id);
	if (giveaway === null) throw new UserFacingError(GONE);
	return giveaway;
}

/** What `/giveaway` was given: one offered in its menu, a message ID, or a link to the message. */
export async function giveawayFrom(guildId: string, given: string): Promise<StoredGiveaway> {
	const trimmed = given.trim();
	const messageId = /(\d{17,20})\/?$/.exec(trimmed)?.[1];
	const found =
		messageId === undefined ? await findGiveaway(guildId, trimmed) : await findGiveawayByMessage(guildId, messageId);
	if (found === null) throw new UserFacingError(GONE);
	return found;
}

/** How far off a typed length such as `2h` is; also what `/schedule` takes. */
export function lengthFrom(typed: string): number {
	const length = parseDuration(typed);
	if (length === null || length <= 0) {
		throw new UserFacingError("That length of time is not valid. Try `30m`, `12h` or `3d`.");
	}
	return length;
}

/** `2h` is two hours from now, `+2h` two hours later than it is, and `-30m` half an hour sooner. */
export function endFrom(typed: string, endAt: Date, now: Date = new Date()): Date {
	const [, sign = "", length = ""] = /^\s*([+\-−–]?)\s*(.*)$/s.exec(typed) ?? [];
	const ms = lengthFrom(length);
	if (sign === "") return new Date(now.getTime() + ms);
	return new Date(endAt.getTime() + (sign === "+" ? ms : -ms));
}

interface StartGiveaway extends Words {
	channelId: string;
	durationMs: number;
	/** Null posts it now. */
	startAt: Date | null;
	hostedBy: string;
	/** What the bot hands the winners itself; null when staff do. */
	gift: Gift | null;
	requirements?: readonly GiveawayRequirement[];
	anyRequirement?: boolean;
	/** Keeps it back until somebody presses Start now, so more requirements can be set first. */
	draft?: boolean;
}

export async function startGiveaway(
	client: TestifyClient,
	guild: Guild,
	draft: StartGiveaway,
	giver: Giver,
): Promise<StoredGiveaway> {
	requireGiver(giver, draft.gift);
	if (draft.gift !== null) {
		if (client.featuresOff.has("economy")) throw new UserFacingError("The economy is switched off on this bot.");
		if (giftName(draft.gift) === null) throw new UserFacingError("That is not something I can give away.");
	}
	const words = checkedWords(draft);
	const now = new Date();
	refuse(giveawayLengthProblem(draft.durationMs));
	if (draft.startAt !== null) refuse(giveawayStartProblem(draft.startAt, now));
	const requirements = await checkedRequirements(client, guild, draft.requirements ?? []);
	await requireSendable(guild, draft.channelId);
	if ((await countOpenGiveaways(guild.id)) >= GIVEAWAY_LIMITS.maxOpen) {
		throw new UserFacingError(
			`A server can have ${String(GIVEAWAY_LIMITS.maxOpen)} giveaways running or scheduled at once. End or delete one first.`,
		);
	}

	const waits = draft.startAt !== null || draft.draft === true;
	const fields = {
		guildId: guild.id,
		channelId: draft.channelId,
		prize: words.prize,
		description: words.description,
		winnerCount: words.winnerCount,
		hostedBy: draft.hostedBy,
		gift: draft.gift,
		durationMs: draft.durationMs,
		requirements,
		anyRequirement: draft.anyRequirement ?? false,
		startAt: draft.startAt ?? now,
		claimedUntil: waits ? null : new Date(now.getTime() + GIVEAWAY_TIMING.leaseMs),
	};
	const created = await createGiveaway(fields, draft.startAt === null && waits ? "draft" : "scheduled");
	return waits ? created : postNow(client, created);
}

/** Posts one somebody is waiting on, and leaves nothing behind when it cannot be. */
async function postNow(client: TestifyClient, claimed: StoredGiveaway): Promise<StoredGiveaway> {
	try {
		if ((await postGiveaway(client, claimed)) === "unreachable") {
			throw new UserFacingError("I cannot post in that channel. Pick one I can send messages to.");
		}
	} catch (error) {
		await removeGiveaway(claimed.guildId, claimed.id);
		throw error;
	}
	return requireGiveaway(claimed.guildId, claimed.id);
}

export interface GiveawayChanges {
	prize?: string | undefined;
	description?: string | undefined;
	winnerCount?: number | undefined;
	/** For one that is running. */
	endAt?: Date | undefined;
	/** For one that has not started. */
	startAt?: Date | undefined;
	durationMs?: number | undefined;
	channelId?: string | undefined;
	/** Decides who may enter from now on; whoever is already in stays in. */
	requirements?: readonly GiveawayRequirement[] | undefined;
	anyRequirement?: boolean | undefined;
}

/** Each field is saved on its own, so two people changing different things keep both. */
export async function changeGiveaway(
	client: TestifyClient,
	guild: Guild,
	id: string,
	changes: GiveawayChanges,
	giver: Giver,
): Promise<StoredGiveaway> {
	const current = await requireGiveaway(guild.id, id);
	if (changes.winnerCount !== undefined) requireGiver(giver, current.gift);
	if (current.status === "ended") throw new UserFacingError("That giveaway has ended. You can only draw it again.");

	if ((changes.requirements?.length ?? 0) > 0 && current.countsReactions) throw new UserFacingError(REACTIONS_COUNT);

	const words = checkedWords({
		prize: changes.prize ?? current.prize,
		description: changes.description ?? current.description,
		winnerCount: changes.winnerCount ?? current.winnerCount,
	});
	const changedWords = {
		...(changes.prize === undefined ? {} : { prize: words.prize }),
		...(changes.description === undefined ? {} : { description: words.description }),
		...(changes.winnerCount === undefined ? {} : { winnerCount: words.winnerCount }),
		...(changes.requirements === undefined
			? {}
			: { requirements: await checkedRequirements(client, guild, changes.requirements, current.requirements) }),
		...(changes.anyRequirement === undefined ? {} : { anyRequirement: changes.anyRequirement }),
	};
	const now = new Date();

	if (current.status === "running") {
		if (changes.startAt !== undefined || changes.durationMs !== undefined || changes.channelId !== undefined) {
			throw new UserFacingError(STARTED);
		}
		if (changes.endAt !== undefined) refuse(giveawayLengthProblem(changes.endAt.getTime() - now.getTime()));
		const saved = await changeRunning(
			guild.id,
			id,
			{ ...changedWords, ...(changes.endAt === undefined ? {} : { endAt: changes.endAt }) },
			now,
		);
		if (saved === null) throw new UserFacingError(TOO_LATE);
		await refreshPost(client, guild.id, id);
		return saved;
	}

	if (changes.endAt !== undefined) {
		throw new UserFacingError("That giveaway has not started. Change when it starts and how long it runs instead.");
	}
	if (changes.startAt !== undefined) refuse(giveawayStartProblem(changes.startAt, now));
	if (changes.durationMs !== undefined) refuse(giveawayLengthProblem(changes.durationMs));
	if (changes.channelId !== undefined) await requireSendable(guild, changes.channelId);
	const saved = await changeScheduled(
		guild.id,
		id,
		{
			...changedWords,
			...(changes.startAt === undefined ? {} : { startAt: changes.startAt, status: "scheduled" as const }),
			...(changes.durationMs === undefined ? {} : { durationMs: changes.durationMs }),
			...(changes.channelId === undefined ? {} : { channelId: changes.channelId }),
		},
		now,
	);
	if (saved === null) throw new UserFacingError(STARTED);
	return saved;
}

/** Moves the end by `byMs` from where it is stored now rather than from where a panel last showed it. */
export async function extendGiveaway(
	client: TestifyClient,
	guild: Guild,
	id: string,
	byMs: number,
): Promise<StoredGiveaway> {
	const { endAt } = await requireGiveaway(guild.id, id);
	if (endAt === null) throw new UserFacingError("That giveaway has not started yet.");
	return changeGiveaway(client, guild, id, { endAt: new Date(endAt.getTime() + byMs) }, { mayGive: false });
}

/** Posts a scheduled one now instead. */
export async function startGiveawayNow(client: TestifyClient, guild: Guild, id: string): Promise<StoredGiveaway> {
	const current = await requireGiveaway(guild.id, id);
	await requireSendable(guild, current.channelId);

	const now = new Date();
	const claimed = await changeScheduled(
		guild.id,
		id,
		{ status: "scheduled", startAt: now, claimedUntil: new Date(now.getTime() + GIVEAWAY_TIMING.leaseMs) },
		now,
	);
	if (claimed === null) throw new UserFacingError("That giveaway has already started.");
	if ((await postGiveaway(client, claimed)) === "unreachable") {
		throw new UserFacingError("I cannot post in that channel. Pick one I can send messages to.");
	}
	return requireGiveaway(guild.id, id);
}

/** Closes it at once and draws it; null when it was already being drawn, so its result is on the way. */
export async function endGiveaway(client: TestifyClient, guildId: string, id: string): Promise<StoredGiveaway | null> {
	const giveaway = await requireGiveaway(guildId, id);
	if (giveaway.status !== "running") {
		throw new UserFacingError(
			giveaway.status === "ended" ? "That giveaway has already ended." : "That giveaway has not started yet.",
		);
	}
	// Closed first, so nobody can enter while the winners are being picked.
	const now = new Date();
	await changeRunning(guildId, id, { endAt: now }, now);
	try {
		return await drawNow(client, id);
	} catch (error) {
		client.logger.warn(
			{ err: toError(error), guildId, giveaway: id },
			"[GIVEAWAY] A giveaway ended early could not be drawn at once. It will be tried again in a couple of minutes.",
		);
		throw new UserFacingError(
			"The giveaway is closed, but Discord did not answer while I was drawing it. I will try again in a couple of minutes.",
		);
	}
}

export function canReroll(giveaway: StoredGiveaway, now: Date = new Date()): boolean {
	if (giveaway.status !== "ended") return false;
	if (giveaway.countsReactions) return true;
	const kept = giveaway.endedAt !== null && now.getTime() - giveaway.endedAt.getTime() < GIVEAWAY_TIMING.keepEntriesMs;
	return kept && (giveaway.entryCount ?? 0) > 0;
}

/** New winners for a finished one: all of them, or one in place of `replacing`. */
export async function rerollGiveaway(
	client: TestifyClient,
	guild: Guild,
	id: string,
	replacing: string | null,
	giver: Giver,
): Promise<StoredGiveaway> {
	const giveaway = await requireGiveaway(guild.id, id);
	requireGiver(giver, giveaway.gift);
	if (giveaway.status !== "ended") {
		throw new UserFacingError("That giveaway has not ended yet, so there is nobody to draw again.");
	}
	if (giveaway.announcePending) throw new UserFacingError("The winners are being announced. Try again in a moment.");
	if (!canReroll(giveaway)) {
		throw new UserFacingError(
			giveaway.entryCount === 0
				? "Nobody entered that giveaway, so there is nobody to draw."
				: `Who entered is only kept for ${String(GIVEAWAY_LIMITS.keepEntriesDays)} days, so that giveaway can no longer be drawn again.`,
		);
	}
	if (replacing !== null && !giveaway.winnerIds.includes(replacing)) {
		throw new UserFacingError("That person is not one of the winners.");
	}
	return redrawWinners(client, guild, giveaway, replacing);
}

export async function deleteGiveaway(client: TestifyClient, guildId: string, id: string): Promise<void> {
	const giveaway = await removeGiveaway(guildId, id);
	if (giveaway === null) throw new UserFacingError(GONE);
	if (giveaway.messageId === null) return;

	try {
		const channel = await client.channels.fetch(giveaway.channelId);
		if (channel?.isTextBased() === true) await channel.messages.delete(giveaway.messageId);
	} catch (error) {
		client.logger.debug({ err: toError(error), guildId }, "[GIVEAWAY] A deleted giveaway's post was already gone.");
	}
}

/** Everything open first, then the newest finished ones: a manager wants what is happening now. */
export async function listGiveaways(client: TestifyClient, guildId: string): Promise<GiveawayRow[]> {
	const named = (id: string): GiveawayRow["winners"][number] => ({ id, tag: client.users.cache.get(id)?.tag ?? null });
	const stored = await listGuildGiveaways(guildId, GIVEAWAY_TIMING.listEnded);
	const running = await countEntriesOf(stored.filter((row) => row.entryCount === null).map((row) => row.id));

	return stored.map((giveaway) => ({
		id: giveaway.id,
		messageId: giveaway.messageId,
		channelId: giveaway.channelId,
		prize: giveaway.prize,
		description: giveaway.description,
		winnerCount: giveaway.winnerCount,
		status: giveaway.status,
		startAt: giveaway.startAt.toISOString(),
		endAt: (giveaway.endAt ?? new Date(giveaway.startAt.getTime() + giveaway.durationMs)).toISOString(),
		durationMs: giveaway.durationMs,
		entries: giveaway.entryCount ?? running.get(giveaway.id) ?? 0,
		winners: giveaway.winnerIds.map(named),
		canReroll: canReroll(giveaway),
		hostedBy: giveaway.hostedBy,
		gift: giveaway.gift === null ? null : giftShown(giveaway.gift),
		waiting: giveaway.prizeWaitingIds.map(named),
		requirements: giveaway.requirements,
		anyRequirement: giveaway.anyRequirement,
		takesRequirements: !giveaway.countsReactions,
	}));
}
