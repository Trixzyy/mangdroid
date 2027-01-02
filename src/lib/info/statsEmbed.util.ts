import { arch, cpus, freemem, platform, totalmem, type as osType } from "node:os";
import { type EmbedBuilder, version as djsVersion } from "discord.js";
import { botName } from "@core/brand";
import { type TestifyClient } from "@core/client";
import { groupsOf, iconFact, linesOf } from "@lib/discord/card.util";
import { embed } from "@lib/discord/embeds.util";
import { formatBytes, formatNumber, formatUptime } from "@lib/format/format.util";
import { isListed } from "@lib/info/helpPages.util";

/** How big the bot is, as `/bot info` and the statistics message both show it. */
export function reachLines(client: TestifyClient): string {
	const members = client.guilds.cache.reduce((total, guild) => total + guild.memberCount, 0);
	return linesOf(
		iconFact("globe", "Servers", formatNumber(client.guilds.cache.size)),
		iconFact("community", "Members", formatNumber(members)),
		iconFact("clipboard", "Commands", formatNumber(client.commands.filter(isListed).size)),
	);
}

/** How it is doing right now. discord.js reports -1 until the first heartbeat is acknowledged. */
export function healthLines(client: TestifyClient, now = Date.now()): string {
	return linesOf(
		iconFact("clock", "Up for", formatUptime(client.startedAt, now)),
		iconFact(
			"chart",
			"Connection to Discord",
			client.ws.ping >= 0 ? `${String(Math.round(client.ws.ping))}ms` : "Not measured yet",
		),
	);
}

/** The machine it runs on. */
export function machineLines(): string {
	return linesOf(
		iconFact("home", "System", `${osType()} (${platform()} ${arch()})`),
		iconFact("settings", "Processor", `${cpus()[0]?.model.trim() ?? "Unknown"} · ${String(cpus().length)} cores`),
		iconFact("chart", "Machine memory", `${formatBytes(totalmem() - freemem())} of ${formatBytes(totalmem())} in use`),
	);
}

/** What the bot itself uses and is built on. */
export function processLines(): string {
	const usage = process.memoryUsage();
	return linesOf(
		iconFact("box", "Bot memory", `${formatBytes(usage.rss)}, ${formatBytes(usage.heapUsed)} of it live`),
		iconFact("wrench", "Node", process.version),
		iconFact("wrench", "discord.js", `v${djsVersion}`),
	);
}

/** Shared by the `/bot stats-channel` command and the interval that refreshes it. */
export function botStatsEmbed(client: TestifyClient): EmbedBuilder {
	return embed({
		category: "info",
		icon: "chart",
		title: `${botName()} statistics`,
		description: groupsOf(reachLines(client), healthLines(client), machineLines(), processLines()),
		thumbnail: client.user?.displayAvatarURL(),
		footer: "Refreshes every five minutes",
	});
}
