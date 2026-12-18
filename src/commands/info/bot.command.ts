import { arch, type as osType, cpus, freemem, platform, totalmem } from "node:os";
import { version as djsVersion } from "discord.js";
import { instanceConfig } from "@config/instance";
import { botName } from "@core/brand";
import { type TestifyClient } from "@core/client";
import { defineCommand, type CommandInput } from "@core/command";
import { projectLinkButtons } from "@lib/bot";
import { embed, reply, row } from "@lib/discord";
import { discordTime, formatBytes, formatUptime } from "@lib/format";
import { reachFields } from "@lib/info";

/** What `/bot status` shows: every figure read from the running client, and said plainly when it is not there. */
export function statusFields(
	client: TestifyClient,
	roundTripMs: number | null,
	now = Date.now(),
): { name: string; value: string; inline: boolean }[] {
	// discord.js reports -1 until the first heartbeat is acknowledged.
	const gateway = client.ws.ping >= 0 ? `${String(Math.round(client.ws.ping))}ms` : "Not measured yet";
	return [
		{ name: "Gateway latency", value: gateway, inline: true },
		{
			name: "Round trip",
			value: roundTripMs === null ? "Not measured" : `${String(roundTripMs)}ms`,
			inline: true,
		},
		{ name: "\u200b", value: "\u200b", inline: true },
		{ name: "Process uptime", value: formatUptime(client.startedAt, now), inline: true },
		{
			name: "Gateway uptime",
			value: client.uptime === null ? "Not connected" : formatUptime(now - client.uptime, now),
			inline: true,
		},
		{ name: "Started", value: discordTime(client.startedAt, "R"), inline: true },
	];
}

async function showStatus(interaction: CommandInput, client: TestifyClient): Promise<void> {
	const title = "Bot status";
	const sentAt = Date.now();
	await reply(interaction, { embeds: [embed({ category: "info", title, description: "Measuring…" })] });
	const roundTrip = Date.now() - sentAt;

	await interaction.editReply({
		embeds: [embed({ category: "info", title, fields: statusFields(client, roundTrip) })],
	});
}

async function showSpecs(interaction: CommandInput, client: TestifyClient): Promise<void> {
	const usage = process.memoryUsage();
	const cpu = cpus()[0];

	await reply(interaction, {
		embeds: [
			embed({
				category: "info",
				title: "Hardware and runtime",
				fields: [
					{ name: "Platform", value: `${osType()} (${platform()} ${arch()})`, inline: true },
					{ name: "CPU", value: cpu?.model.trim() ?? "Unknown", inline: true },
					{ name: "Cores", value: String(cpus().length), inline: true },
					{ name: "Heap used", value: formatBytes(usage.heapUsed), inline: true },
					{ name: "RSS", value: formatBytes(usage.rss), inline: true },
					{
						name: "System memory",
						value: `${formatBytes(totalmem() - freemem())} / ${formatBytes(totalmem())}`,
						inline: true,
					},
					{ name: "Node", value: process.version, inline: true },
					{ name: "discord.js", value: `v${djsVersion}`, inline: true },
					{ name: "Latency", value: `${Math.max(0, Math.round(client.ws.ping))}ms`, inline: true },
				],
			}),
		],
	});
}

async function showInfo(interaction: CommandInput, client: TestifyClient): Promise<void> {
	await reply(interaction, {
		embeds: [
			embed({
				category: "info",
				title: `About ${botName()}`,
				description: "An open source, multipurpose Discord bot written in TypeScript.",
				fields: [...reachFields(client), { name: "Developer", value: instanceConfig().developer, inline: true }],
				thumbnail: client.user?.displayAvatarURL(),
			}),
		],
		components: [row(...projectLinkButtons())],
	});
}

export default defineCommand({
	name: "bot",
	description: "Information about the bot itself.",
	category: "info",
	private: true,
	subcommands: [
		{ name: "info", description: "General information about the bot.", run: showInfo },
		{
			name: "status",
			description: "The bot's latency, and how long it has been running.",
			// `t?ping` and `t?uptime` are what /ping and /bot uptime were, so both prefix forms land here.
			aliases: ["ping", "latency", "uptime"],
			run: showStatus,
		},
		{ name: "specs", description: "Hardware and runtime details.", run: showSpecs },
	],
});
