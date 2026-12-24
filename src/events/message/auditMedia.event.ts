import { defineMessageHandler } from "@core/message";
import { startCopy } from "@lib/moderation";

/** Copies media where a server asked the audit log to keep it; the download is never waited on. */
export default defineMessageHandler({
	name: "auditMedia",
	// Before a prefix command or a filter can stop the chain, since the message they act on may be deleted next.
	order: 1,
	withoutDatabase: true,
	run(message, client) {
		startCopy(client, message);
		return Promise.resolve();
	},
});
