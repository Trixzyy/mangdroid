import { Events, type Message, type PartialMessage } from "discord.js";
import { type TestifyClient } from "@core/client";
import { defineEvent } from "@core/event";
import {
	describeAttachment,
	listField,
	loggedMessage,
	removedAttachments,
	shownContent,
	writeAuditLog,
} from "@lib/moderation";

export default defineEvent({
	name: Events.MessageUpdate,
	async run(client: TestifyClient, before: Message | PartialMessage, after: Message | PartialMessage) {
		if (!after.guild || after.author?.bot === true) return;
		const was = loggedMessage(before);
		const now = loggedMessage(after);
		// A partial "before" holds no attachments, so only a cached message can show one was taken away.
		const removed = before.partial ? [] : removedAttachments(was.attachments, now.attachments);
		const reworded = before.content !== after.content;
		if (!reworded && removed.length === 0) return;

		await writeAuditLog(client, after.guild, {
			event: "messageUpdate",
			title: removed.length > 0 && !reworded ? "Attachment removed" : "Message edited",
			tone: "updated",
			channelIds: [after.channelId],
			fields: [
				{ name: "Author", value: after.author ? `${after.author}` : "Unknown", inline: true },
				{ name: "Channel", value: `<#${after.channelId}>`, inline: true },
				...(reworded
					? [
							{ name: "Before", value: shownContent(was.content, 900) },
							{ name: "After", value: shownContent(now.content, 900) },
						]
					: []),
				...(removed.length > 0 ? [{ name: "Removed", value: listField(removed.map(describeAttachment)) }] : []),
			],
			media:
				removed.length > 0
					? client.auditMedia.take(
							after.id,
							removed.map((attachment) => attachment.id),
						)
					: null,
		});
	},
});
