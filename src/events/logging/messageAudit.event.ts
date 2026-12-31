import { Events, type Message, type PartialMessage } from "discord.js";
import { type TestifyClient } from "@core/client";
import { defineEvent } from "@core/event";
import { loggedMessage, mediaFields, shownContent, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.MessageDelete,
	async run(client: TestifyClient, message: Message | PartialMessage) {
		if (!message.guild || message.author?.bot === true) return;
		const logged = loggedMessage(message);

		await writeAuditLog(client, message.guild, {
			event: "messageDelete",
			title: "Message deleted",
			tone: "deleted",
			channelIds: [message.channelId],
			fields: [
				{ name: "Author", value: message.author ? `${message.author}` : "Unknown", inline: true },
				{ name: "Channel", value: `<#${message.channelId}>`, inline: true },
				{ name: "Content", value: shownContent(logged.content, 1_000) },
				...mediaFields(logged),
			],
			media: client.auditMedia.take(message.id),
		});
	},
});
