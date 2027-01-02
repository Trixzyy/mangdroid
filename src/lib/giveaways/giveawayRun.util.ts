import {
	DiscordAPIError,
	type Guild,
	type GuildTextBasedChannel,
	PermissionFlagsBits,
	RESTJSONErrorCodes,
} from "discord.js";
import { type TestifyClient } from "@core/client";
import { toError, UserFacingError } from "@core/errors";
import { withGuildTheme } from "@core/theme";
import { type EntryHeld } from "@database/models/giveaway.schema";
import {
	claimDueGiveaway,
	expireEntries,
	findGiveaway,
	listEntrants,
	listHeld,
	listRunningGiveaways,
	markAnnounced,
	markPosted,
	markUnpostable,
	recordWinners,
	replaceWinners,
	type StoredGiveaway,
} from "@database/repositories/giveawayRepository";
import { canPostNow, refusedForGood } from "@lib/discord/channels.util";
import { escapeMarkdown } from "@lib/format/format.util";
import { drawWinners, fairPick, type Chooser } from "@lib/giveaways/giveawayDraw.util";
import { refreshPost } from "@lib/giveaways/giveawayEntries.util";
import { giveawayPost, winnersPost } from "@lib/giveaways/giveawayPost.util";
import { type HandedOut, handOutPrizes } from "@lib/giveaways/giveawayPrizes.util";
import { carryOverLegacyGiveaways, enterReactions } from "@lib/giveaways/giveawayReactions.util";
import { keepsPlace } from "@lib/giveaways/giveawayRequirements.util";
import { GIVEAWAY_TIMING } from "@lib/giveaways/giveaways.constants";

/** Posting, drawing and announcing: each step is claimed, stored before anybody is told, and picked up again if cut short. */

/** Posts, draws and announces whatever is due, across every server. */
export async function runDueGiveaways(client: TestifyClient): Promise<void> {
	for (let handled = 0; handled < GIVEAWAY_TIMING.perRun; handled += 1) {
		const due = await claimDueGiveaway(new Date(), GIVEAWAY_TIMING.leaseMs);
		if (due === null) return;

		try {
			await advance(client, due);
		} catch (error) {
			// Left claimed, so it is tried again once the claim runs out.
			client.logger.warn(
				{ err: toError(error), guildId: due.guildId, giveaway: due.id, status: due.status },
				"[GIVEAWAY] A giveaway could not be moved on. It will be tried again in a couple of minutes.",
			);
		}
	}
}

/** Once after each start: carries over the old library's giveaways, and shows entries the last run had not got to. */
export async function resumeGiveaways(client: TestifyClient): Promise<void> {
	await carryOverLegacyGiveaways(client);
	for (const giveaway of await listRunningGiveaways()) {
		const guild = client.guilds.cache.get(giveaway.guildId);
		if (guild === undefined) continue;
		await enterReactions(guild, giveaway).catch((error: unknown) => {
			client.logger.warn(
				{ err: toError(error), guildId: guild.id, giveaway: giveaway.id },
				"[GIVEAWAY] Could not read the reactions on an older giveaway yet. They are read again before it is drawn.",
			);
		});
		await refreshPost(client, guild.id, giveaway.id);
	}
}

async function advance(client: TestifyClient, claimed: StoredGiveaway): Promise<void> {
	if (claimed.status === "scheduled") {
		if ((await postGiveaway(client, claimed)) !== "unreachable") return;
		await markUnpostable(claimed);
		await tellHost(
			client,
			claimed,
			`I could not start your giveaway for **${escapeMarkdown(claimed.prize)}**, because I cannot post in <#${claimed.channelId}>. Fix that, then set a new start time with \`/giveaway edit\`.`,
		);
		return;
	}

	if (claimed.status === "ended" && !claimed.announcePending) {
		await release(claimed, await handOutPrizes(client, claimed));
		return;
	}

	const drawn = claimed.status === "running" ? await draw(client, claimed) : claimed;
	if (drawn !== null) await announce(client, drawn);
}

/** Posts one that is due. Its length counts from here, so one that starts late still runs in full. */
export async function postGiveaway(
	client: TestifyClient,
	claimed: StoredGiveaway,
): Promise<"posted" | "deleted" | "unreachable"> {
	const guild = client.guilds.cache.get(claimed.guildId);
	const channel = guild === undefined ? null : await channelOf(guild, claimed.channelId);
	if (channel === null) return "unreachable";

	const startAt = new Date();
	const endAt = new Date(startAt.getTime() + claimed.durationMs);
	let messageId: string;
	try {
		const message = await withGuildTheme(claimed.guildId, () =>
			channel.send({
				...giveawayPost({ ...claimed, status: "running", startAt, endAt }, 0),
				// Discord answers a repeat of the same nonce with the message it already made.
				nonce: claimed.id,
				enforceNonce: true,
			}),
		);
		messageId = message.id;
	} catch (error) {
		if (refusedForGood(error)) return "unreachable";
		throw error;
	}

	if ((await markPosted(claimed, { messageId, startAt, endAt })) !== null) return "posted";
	if ((await findGiveaway(claimed.guildId, claimed.id)) !== null) return "posted";
	await channel.messages.delete(messageId);
	return "deleted";
}

async function channelOf(guild: Guild, channelId: string): Promise<GuildTextBasedChannel | null> {
	const channel = await guild.channels.fetch(channelId).catch((error: unknown) => {
		if (refusedForGood(error)) return null;
		throw error;
	});
	return channel?.isTextBased() === true && channel.isSendable() ? channel : null;
}

/** Asked of Discord itself, because a cached member may have left, or lost what let them in, since. */
async function canWin(
	guild: Guild,
	giveaway: StoredGiveaway,
	userId: string,
	held: EntryHeld | undefined,
): Promise<boolean> {
	try {
		const member = await guild.members.fetch({ user: userId, force: true });
		return !member.user.bot && (held === undefined || keepsPlace(held, giveaway, member));
	} catch (error) {
		const gone: unknown[] = [RESTJSONErrorCodes.UnknownMember, RESTJSONErrorCodes.UnknownUser];
		if (error instanceof DiscordAPIError && gone.includes(error.code)) return false;
		throw error;
	}
}

/** Draws and stores the winners. Any doubt about who may win throws, so nobody is passed over for a failed request. */
async function draw(
	client: TestifyClient,
	claimed: StoredGiveaway,
	pick: Chooser = fairPick,
): Promise<StoredGiveaway | null> {
	const guild = client.guilds.cache.get(claimed.guildId);
	if (guild?.available === false) throw new Error("Discord says the server is unavailable right now.");
	if (guild !== undefined) await enterReactions(guild, claimed);

	const [entrants, held] = await Promise.all([listEntrants(claimed.id), listHeld(claimed.id)]);
	const winnerIds =
		guild === undefined
			? []
			: await drawWinners(
					entrants,
					claimed.winnerCount,
					(userId) => canWin(guild, claimed, userId, held.get(userId)),
					pick,
				);

	const endedAt = new Date();
	const drawn = await recordWinners(claimed, { winnerIds, entryCount: entrants.length, endedAt });
	if (drawn === null) return null;

	await expireEntries(claimed.id, new Date(endedAt.getTime() + GIVEAWAY_TIMING.keepEntriesMs));
	client.logger.info(
		{ guildId: drawn.guildId, giveaway: drawn.id, entries: entrants.length, winners: winnerIds.length },
		"[GIVEAWAY] Drew a giveaway.",
	);
	return drawn;
}

async function release(claimed: StoredGiveaway, handed: HandedOut): Promise<void> {
	await markAnnounced(claimed, handed.late.length === 0 ? null : new Date(Date.now() + GIVEAWAY_TIMING.prizeRetryMs));
}

async function announce(client: TestifyClient, drawn: StoredGiveaway): Promise<void> {
	const handed = await handOutPrizes(client, drawn);
	await refreshPost(client, drawn.guildId, drawn.id);

	const guild = client.guilds.cache.get(drawn.guildId);
	const told = guild !== undefined && (await sendWinners(guild, drawn, drawn.winnerIds, false, handed));
	if (!told && guild !== undefined) {
		const winners = drawn.winnerIds.length === 0 ? "nobody" : drawn.winnerIds.map((id) => `<@${id}>`).join(", ");
		await tellHost(
			client,
			drawn,
			`Your giveaway for **${escapeMarkdown(drawn.prize)}** has ended, but I cannot post in <#${drawn.channelId}> to say so. The winners: ${winners}.`,
		);
	}
	await release(drawn, handed);
}

/** False when the channel will never take it. */
async function sendWinners(
	guild: Guild,
	giveaway: StoredGiveaway,
	winnerIds: readonly string[],
	again: boolean,
	handed: HandedOut,
): Promise<boolean> {
	const channel = await channelOf(guild, giveaway.channelId);
	if (channel === null) return false;

	const replies = giveaway.messageId !== null && canPostNow(channel, [PermissionFlagsBits.ReadMessageHistory]);
	try {
		await withGuildTheme(guild.id, () =>
			channel.send({
				...winnersPost(giveaway, winnerIds, again, handed),
				...(replies && giveaway.messageId !== null
					? { reply: { messageReference: giveaway.messageId, failIfNotExists: false } }
					: {}),
				...(again ? {} : { nonce: `w${giveaway.id}`, enforceNonce: true }),
			}),
		);
		return true;
	} catch (error) {
		if (refusedForGood(error)) return false;
		throw error;
	}
}

async function tellHost(client: TestifyClient, giveaway: StoredGiveaway, content: string): Promise<void> {
	client.logger.info(
		{ guildId: giveaway.guildId, channelId: giveaway.channelId, giveaway: giveaway.id },
		"[GIVEAWAY] A giveaway's channel is gone, or the bot may not post there.",
	);
	if (giveaway.hostedBy === null) return;
	await client.users.send(giveaway.hostedBy, { content, allowedMentions: { parse: [] } }).catch((error: unknown) => {
		client.logger.debug({ err: toError(error) }, "[GIVEAWAY] The host could not be told.");
	});
}

/** Draws one that has just been closed; null when the job is already drawing it. */
export async function drawNow(client: TestifyClient, id: string): Promise<StoredGiveaway | null> {
	const claimed = await claimDueGiveaway(new Date(), GIVEAWAY_TIMING.leaseMs, id);
	if (claimed?.status !== "running") return null;

	const drawn = await draw(client, claimed);
	if (drawn !== null) await announce(client, drawn);
	return drawn;
}

/** Draws again from who entered, for every winner or in place of one, leaving out everybody already drawn. */
export async function redrawWinners(
	client: TestifyClient,
	guild: Guild,
	giveaway: StoredGiveaway,
	replacing: string | null,
	pick: Chooser = fairPick,
): Promise<StoredGiveaway> {
	await enterReactions(guild, giveaway);
	const before = new Set([...giveaway.drawnIds, ...giveaway.winnerIds]);
	const [entrants, held] = await Promise.all([listEntrants(giveaway.id), listHeld(giveaway.id)]);
	const fresh = await drawWinners(
		entrants.filter((userId) => !before.has(userId)),
		replacing === null ? giveaway.winnerCount : 1,
		(userId) => canWin(guild, giveaway, userId, held.get(userId)),
		pick,
	);
	if (fresh.length === 0) {
		throw new UserFacingError(
			"There is nobody left to draw. Everybody who entered has already been drawn, has left the server, or has lost what let them in.",
		);
	}

	const winnerIds =
		replacing === null ? fresh : giveaway.winnerIds.flatMap((userId) => (userId === replacing ? fresh : [userId]));
	const saved = await replaceWinners(giveaway, {
		winnerIds,
		drawnIds: [...before, ...fresh],
		entryCount: giveaway.entryCount ?? entrants.length,
	});
	if (saved === null)
		throw new UserFacingError("Somebody else changed the winners at the same moment. Look again first.");
	// Reactions were only now read for one carried over already finished.
	if (giveaway.countsReactions) {
		await expireEntries(giveaway.id, new Date(Date.now() + GIVEAWAY_TIMING.keepEntriesMs));
	}

	const handed = await handOutPrizes(client, saved);
	await refreshPost(client, guild.id, saved.id);
	if (!(await sendWinners(guild, saved, fresh, true, handed))) {
		throw new UserFacingError(`The new winners are drawn, but I cannot post in <#${saved.channelId}> to tell them.`);
	}
	return saved;
}
