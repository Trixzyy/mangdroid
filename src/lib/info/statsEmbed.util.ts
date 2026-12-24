import { cpus, freemem, totalmem } from "node:os";
import { type EmbedBuilder, version as djsVersion } from "discord.js";
import { botName } from "@core/brand";
import { type TestifyClient } from "@core/client";
import { fact, factsInline, groupsOf, linesOf } from "@lib/discord/card.util";
import { embed } from "@lib/discord/embeds.util";
import { formatBytes, formatNumber, formatUptime } from "@lib/format/format.util";

/** How big the bot is and how it is doing right now, as `/bot info` and the statistics message both show it. */
export function reachLines(client: TestifyClient): string {
	const members = client.guilds.cache.reduce((total, guild) => total + guild.memberCount, 0);
	const servers = client.guilds.cache.size;

	return linesOf(
		`**${formatNumber(members)}** members in **${formatNumber(servers)}** ${servers === 1 ? "server" : "servers"}`,
		factsInline(
			fact("Commands", formatNumber(client.commands.size)),
			fact("Up for", formatUptime(client.startedAt)),
			fact("Latency", client.ws.ping >= 0 && `${String(Math.round(client.ws.ping))}ms`),
		),
	);
}

/** What the bot runs on, as `/bot specs` and the statistics message both show it. */
export function hostLines(): string {
	const usage = process.memoryUsage();

	return linesOf(
		factsInline(fact("Memory", formatBytes(usage.rss)), fact("Of it in use", formatBytes(usage.heapUsed))),
		fact("Machine", `${formatBytes(totalmem() - freemem())} of ${formatBytes(totalmem())} in use`),
		fact("Processor", cpus()[0]?.model.trim() ?? null),
		factsInline(fact("Node", process.version), fact("discord.js", `v${djsVersion}`)),
	);
}

/** Shared by the `/bot-stats-channel` command and the interval that refreshes it. */
export function botStatsEmbed(client: TestifyClient): EmbedBuilder {
	return embed({
		category: "info",
		title: `${botName()} statistics`,
		description: groupsOf(reachLines(client), hostLines()),
		thumbnail: client.user?.displayAvatarURL(),
		footer: "Refreshes every five minutes",
	});
}
