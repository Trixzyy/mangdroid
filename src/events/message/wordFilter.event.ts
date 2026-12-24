import { defineMessageHandler } from "@core/message";
import { filterMessage } from "@lib/wordFilter";

export default defineMessageHandler({
	name: "wordFilter",
	// Before the prefix commands, so a caught message is gone before anything answers it.
	order: 3,
	// Its settings are held in memory, so an outage is no time to let anything be said.
	withoutDatabase: true,
	async run(message, client) {
		return filterMessage(message, client);
	},
});
