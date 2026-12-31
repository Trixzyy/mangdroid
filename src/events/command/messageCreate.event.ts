import { Events, type Message } from "discord.js";
import { defineEvent } from "@core/event";
import { runMessageHandlers } from "@core/message";

let warnedAboutContent = false;

/** Nothing in it that Discord would show, which is not so for a sticker, a poll or a forwarded message. */
export const isBlank = (message: Message): boolean =>
	message.content === "" &&
	message.attachments.size === 0 &&
	message.stickers.size === 0 &&
	message.poll === null &&
	message.messageSnapshots.size === 0;

/** The only `messageCreate` listener. */
export default defineEvent({
	name: Events.MessageCreate,
	async run(client, message: Message) {
		if (message.system || message.webhookId !== null) return;

		// Without the Message Content intent every message arrives blank.
		if (!warnedAboutContent && !message.author.bot && isBlank(message)) {
			warnedAboutContent = true;
			client.logger.warn(
				"[INTENTS] Messages are arriving with no text. Turn on the Message Content intent: " +
					"Discord Developer Portal → your app → Bot → Privileged Gateway Intents. " +
					"Prefix commands cannot work until you do.",
			);
		}

		await runMessageHandlers(message, client);
	},
});
