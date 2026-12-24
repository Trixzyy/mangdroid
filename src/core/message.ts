import { DiscordAPIError, type Message, RESTJSONErrorCodes } from "discord.js";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { withGuildTheme } from "@core/theme";

export interface MessageHandler {
	name: string;
	order?: number;
	/** Set this to also see messages from bots. */
	allowBots?: boolean;
	/** Return true to stop the handlers after this one from running. */
	run(message: Message, client: TestifyClient): Promise<boolean | void>;
}

export const MESSAGE_HANDLER = Symbol.for("testify.messageHandler");

export function defineMessageHandler(handler: MessageHandler): MessageHandler {
	return Object.defineProperty(handler, MESSAGE_HANDLER, { value: true, enumerable: false });
}

/** What Discord answers where a server has not given the bot a permission, which is that server's to change. */
const REFUSED = new Set<number | string>([
	RESTJSONErrorCodes.MissingAccess,
	RESTJSONErrorCodes.MissingPermissions,
	RESTJSONErrorCodes.CannotReplyWithoutPermissionToReadMessageHistory,
	RESTJSONErrorCodes.ThreadLocked,
]);

export async function runMessageHandlers(message: Message, client: TestifyClient): Promise<void> {
	// Paused means paused: no XP, no counting, no automod, no prefix commands.
	if (client.paused) return;

	for (const handler of client.messageHandlers) {
		if (message.author.bot && !handler.allowBots) continue;

		try {
			const guildId = message.guild?.id ?? null;
			if ((await withGuildTheme(guildId, () => handler.run(message, client))) === true) return;
		} catch (error) {
			const context = {
				err: toError(error),
				handler: handler.name,
				guildId: message.guildId,
				channelId: message.channelId,
			};
			if (error instanceof DiscordAPIError && REFUSED.has(error.code)) {
				client.logger.warn(
					context,
					"[MESSAGE_HANDLER] Discord refused a message handler. The bot is missing a permission there.",
				);
				continue;
			}

			client.logger.error(context, "[MESSAGE_HANDLER_ERROR] A message handler failed.");
		}
	}
}
