import { Events, SnowflakeUtil } from "discord.js";
import { type TestifyClient } from "@core/client";
import { defineEvent } from "@core/event";
import { bulkExport, deleterText, findBulkDeleter, loggedMessage, writeAuditLog } from "@lib/moderation";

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
		const cached = entries.filter((entry) => entry.message !== null).length;
		const deleter = await findBulkDeleter(channel.guild, channel.id);

		await writeAuditLog(client, channel.guild, {
			event: "messageBulkDelete",
			title: "Messages deleted in bulk",
			tone: "deleted",
			channelIds: [channel.id],
			fields: [
				{ name: "Channel", value: `<#${channel.id}>`, inline: true },
				{ name: "Messages", value: `${String(entries.length)} (${String(cached)} cached)`, inline: true },
				{ name: "Deleted by", value: deleterText(deleter), inline: true },
			],
			files: [
				{
					name: `deleted-messages-${channel.id}.txt`,
					data: Buffer.from(bulkExport(channel.name, entries, deletedAt), "utf8"),
				},
			],
		});
	},
});
