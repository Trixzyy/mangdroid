import { Events, type Guild, type GuildAuditLogsEntry } from "discord.js";
import { type TestifyClient } from "@core/client";
import { defineEvent } from "@core/event";
import { watchAuditEntry } from "@lib/antiNuke";

/** The watchdog reads the same entries as outside cases, so it too needs View Audit Log. */
export default defineEvent({
	name: Events.GuildAuditLogEntryCreate,
	async run(client: TestifyClient, entry: GuildAuditLogsEntry, guild: Guild) {
		await watchAuditEntry(client, guild, entry);
	},
});
