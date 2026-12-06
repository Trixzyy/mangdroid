import { Events, type Guild, type GuildAuditLogsEntry } from "discord.js";
import { type TestifyClient } from "@core/client";
import { defineEvent } from "@core/event";
import { recordOutsideAction } from "@lib/moderation";

/** Discord sends an entry only to a bot holding View Audit Log, so without it nothing here runs. */
export default defineEvent({
	name: Events.GuildAuditLogEntryCreate,
	async run(client: TestifyClient, entry: GuildAuditLogsEntry, guild: Guild) {
		await recordOutsideAction(client, guild, entry);
	},
});
