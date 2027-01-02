import { Events, SnowflakeUtil } from "discord.js";
import { type TestifyClient } from "@core/client";
import { defineEvent } from "@core/event";
import { bulkExport, loggedMessage, messagesCleared, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.MessageBulkDelete,
	async run(client: TestifyClient, messages, channel) {
		if (!("guild" in channel)) return;
		const deletedAt = Date.now();
		const entries = [...messages.values()].map((message) => ({
			id: message.id,
			at: Number(SnowflakeUtil.timestampFrom(message.id)),
			author: message.partial
				? null
				: { id: message.author.id, username: message.author.username, bot: message.author.bot },
			message: message.partial ? null : loggedMessage(message),
		}));
		const file = {
			name: `deleted-messages-${channel.id}.txt`,
			data: Buffer.from(bulkExport(channel.name, entries, deletedAt), "utf8"),
		};

		await writeAuditLog(client, channel.guild, messagesCleared(messages, channel, [file]));
	},
});
