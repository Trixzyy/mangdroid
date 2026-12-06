import { Events, type Message, type PartialMessage } from "discord.js";
import { type TestifyClient } from "@core/client";
import { defineEvent } from "@core/event";
import { getWordFilter } from "@database/repositories/wordFilterRepository";
import { filterMessage } from "@lib/wordFilter";

export default defineEvent({
	name: Events.MessageUpdate,
	async run(client: TestifyClient, before: Message | PartialMessage, after: Message | PartialMessage) {
		if (after.guildId === null || (before.content !== null && before.content === after.content)) return;
		if (!(await getWordFilter(after.guildId)).checkEdits) return;

		const message = after.partial ? await after.fetch().catch(() => null) : after;
		if (message !== null) await filterMessage(message, client);
	},
});
