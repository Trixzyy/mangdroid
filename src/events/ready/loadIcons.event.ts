import { Events } from "discord.js";
import { loadIcons } from "@core/emoji";
import { toError } from "@core/errors";
import { defineEvent } from "@core/event";

/** The icons are looked up by name, so the same code works for every application they are uploaded to. */
export default defineEvent({
	name: Events.ClientReady,
	once: true,
	async run(client) {
		try {
			const { found, missing } = await loadIcons(client);
			if (missing.length === 0) {
				client.logger.debug({ found }, "[ICONS] Every icon is uploaded.");
				return;
			}
			client.logger.warn(
				{ found, missing },
				`[ICONS] ${String(missing.length)} icons are not uploaded, so their Unicode emoji stand in. Run \`npm run emoji:sync\` and restart the bot.`,
			);
		} catch (error: unknown) {
			client.logger.warn(
				{ err: toError(error) },
				"[ICONS] Could not read the application's emojis, so every icon is its Unicode emoji until the next restart.",
			);
		}
	},
});
