import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { reportCutShort } from "@lib/antiNuke";

/** A response the bot was still making when it stopped is reported, so nobody believes it finished. */
export default defineEvent({
	name: Events.ClientReady,
	once: true,
	async run(client) {
		await reportCutShort(client);
	},
});
