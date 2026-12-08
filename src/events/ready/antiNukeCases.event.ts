import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { observeCase } from "@lib/antiNuke";
import { onCaseRecorded } from "@lib/moderation";

/** A ban made through the bot is the bot's in the audit log, so the watchdog hears of it from the case instead. */
export default defineEvent({
	name: Events.ClientReady,
	once: true,
	run(client) {
		onCaseRecorded((guild, input) => {
			observeCase(client, guild, input);
		});
	},
});
