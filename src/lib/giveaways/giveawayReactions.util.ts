import { DiscordAPIError, type Guild, type MessageReaction, RESTJSONErrorCodes } from "discord.js";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import {
	addGiveawayEntries,
	carryOverGiveaway,
	listLegacyGiveaways,
	type StoredGiveaway,
} from "@database/repositories/giveawayRepository";
import { refusedForGood } from "@lib/discord/channels.util";

/** Giveaways from when members entered with a reaction, which still count for whoever left one. */

const REACTION = "🎉";

const PAGE = 100;

/** The entry reaction on its post, or null when the post or its channel is gone for good. */
async function reactionOn(guild: Guild, giveaway: StoredGiveaway): Promise<MessageReaction | null> {
	if (giveaway.messageId === null) return null;
	try {
		const channel = await guild.channels.fetch(giveaway.channelId);
		if (channel?.isTextBased() !== true) return null;
		const message = await channel.messages.fetch({ message: giveaway.messageId, force: true });
		return message.reactions.cache.find((reaction) => reaction.emoji.name === REACTION) ?? null;
	} catch (error) {
		if (refusedForGood(error)) return null;
		if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownMessage) return null;
		throw error;
	}
}

/** Enters everybody who reacted. Throws when Discord does not answer, since a draw without them would not be fair. */
export async function enterReactions(guild: Guild, giveaway: StoredGiveaway): Promise<void> {
	if (!giveaway.countsReactions) return;
	const reaction = await reactionOn(guild, giveaway);
	if (reaction === null) return;

	let after: string | undefined;
	let more = true;
	while (more) {
		const page = await reaction.users.fetch({ limit: PAGE, ...(after === undefined ? {} : { after }) });
		await addGiveawayEntries(
			giveaway,
			page.filter((user) => !user.bot).map((user) => user.id),
		);
		after = page.lastKey();
		more = page.size === PAGE;
	}
}

/** Takes one person's reaction off, so leaving lasts; false when the bot may not. */
export async function dropReaction(guild: Guild, giveaway: StoredGiveaway, userId: string): Promise<boolean> {
	try {
		await (await reactionOn(guild, giveaway))?.users.remove(userId);
		return true;
	} catch {
		return false;
	}
}

/** Moves the giveaways the old library kept into the bot's own records, once each. */
export async function carryOverLegacyGiveaways(client: TestifyClient): Promise<void> {
	const waiting = await listLegacyGiveaways();
	for (const old of waiting) {
		await carryOverGiveaway(old).catch((error: unknown) => {
			client.logger.warn(
				{ err: toError(error), guildId: old.guildId, messageId: old.messageId },
				"[GIVEAWAY] Could not carry over an older giveaway. It is tried again at the next start.",
			);
		});
	}
	if (waiting.length > 0) {
		client.logger.info({ count: waiting.length }, "[GIVEAWAY] Carried over giveaways from the old reaction system.");
	}
}
