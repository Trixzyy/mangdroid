import { Collection } from "discord.js";
import { type TestifyClient } from "@core/client";
import { subcommandsOf } from "@core/command";
import { loadEverything } from "@core/loader";
import { createLogger } from "@core/logger";

const client = {
	commands: new Collection(),
	aliases: new Collection(),
	buttons: new Collection(),
	contextMenus: new Collection(),
	messageHandlers: [],
	logger: createLogger("fatal", false),
	on: () => undefined,
	once: () => undefined,
} as unknown as TestifyClient;
loadEverything(client);

function privateNames(): string[] {
	const names: string[] = [];
	for (const command of client.commands.values()) {
		if (command.private === true) names.push(command.name);
		for (const sub of subcommandsOf(command)) {
			if (command.private !== true && sub.private === true) names.push(`${command.name} ${sub.name}`);
		}
	}
	return names.sort();
}

describe("which commands answer privately", () => {
	/** Agreed command by command, so a server is not flooded and nothing meant to be seen goes missing. */
	it("is exactly the agreed list", () => {
		expect(privateNames()).toEqual(
			[
				"add",
				"afk",
				"announce",
				"anti-link",
				"appeals",
				"ask",
				"audit-logging",
				"auto-responder",
				"auto-role",
				"automod",
				"balance",
				"beg",
				"birthday list",
				"birthday remove",
				"birthday set",
				"birthday settings",
				"blacklist",
				"bot",
				"bounty place",
				"calculate",
				"case list",
				"case log",
				"case outside",
				"case view",
				"clear",
				"counting",
				"create",
				"daily",
				"delete-my-data",
				"bank",
				"dm",
				"economy",
				"feedback",
				"eval",
				"flush-logs",
				"gather",
				"giveaway",
				"guild-list",
				"help",
				"idea settings",
				"idea submit",
				"impersonate",
				"inventory",
				"invites settings",
				"levelling",
				"lottery delete",
				"lottery enter",
				"lottery freeze",
				"lottery setup",
				"modmail open",
				"modmail settings",
				"music status",
				"music system",
				"nickname",
				"permissions",
				"pet feed",
				"pet rehome",
				"pet rename",
				"pet shop",
				"pet trip",
				"pet walk",
				"prefix",
				"privacy",
				"profile",
				"quests",
				"raid-protection",
				"remind list",
				"remind me",
				"reset",
				"rob",
				"role",
				"role-menu",
				"role-info",
				"say",
				"server-info",
				"shardlens",
				"shop",
				"softban list",
				"staff",
				"starboard",
				"schedule add",
				"schedule list",
				"sticky-message",
				"temp-voice",
				"ticket",
				"treasure",
				"user-info",
				"verify",
				"voice-stats",
				"warn punishments",
				"welcome",
				"word-filter",
				"work",
			].sort(),
		);
	});
});

/** Each of these waits for a direct message or a webhook as well, and took nearly all of Discord's three seconds. */
it("answers at once for every command that is always slow", () => {
	const atOnce: string[] = [];
	for (const command of client.commands.values()) {
		if (command.defer === true) atOnce.push(command.name);
		for (const sub of subcommandsOf(command)) if (sub.defer === true) atOnce.push(`${command.name} ${sub.name}`);
	}
	expect(atOnce.sort()).toEqual(
		["ban", "dm", "impersonate", "kick", "mute", "softban", "unban", "unmute", "warn create"].sort(),
	);
});
