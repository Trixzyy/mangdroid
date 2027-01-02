import { Events, type Message, type PartialMessage } from "discord.js";
import { defineEvent } from "@core/event";
import { filesTakenOff, messageEdited, writeAuditLog } from "@lib/moderation";

export default defineEvent({
	name: Events.MessageUpdate,
	async run(client, before: Message | PartialMessage, after: Message | PartialMessage) {
		if (!after.guild || after.author?.bot === true) return;

		const removed = filesTakenOff(before, after).map((file) => file.id);
		const media = removed.length === 0 ? null : client.auditMedia.take(after.id, removed);
		await writeAuditLog(client, after.guild, messageEdited(before, after, after.guild.id, { media }));
	},
});
