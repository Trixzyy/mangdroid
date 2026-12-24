import { arch, type as osType, cpus, platform } from "node:os";
import { instanceConfig } from "@config/instance";
import { botName } from "@core/brand";
import { type TestifyClient } from "@core/client";
import { defineCommand, type CommandInput } from "@core/command";
import { projectLinkButtons } from "@lib/bot";
import { embed, fact, groupsOf, linesOf, reply, row } from "@lib/discord";
import { formatUptime } from "@lib/format";
import { hostLines, reachLines } from "@lib/info";

/** What `/bot status` shows: every figure read from the running client, and said plainly when it is not there. */
export function statusLines(client: TestifyClient, roundTripMs: number, now = Date.now()): string {
	// discord.js reports -1 until the first heartbeat is acknowledged.
	const gateway = client.ws.ping >= 0 ? `${String(Math.round(client.ws.ping))}ms` : "not measured yet";
	return linesOf(
		`**Answered in ${String(roundTripMs)}ms**`,
		fact("Connection to Discord", gateway),
		fact("Up for", formatUptime(client.startedAt, now)),
		client.uptime === null
			? "Not connected to Discord right now."
			: fact("Connected for", formatUptime(now - client.uptime, now)),
	);
}

async function showStatus(interaction: CommandInput, client: TestifyClient): Promise<void> {
	const title = "Bot status";
	const sentAt = Date.now();
	await reply(interaction, { embeds: [embed({ category: "info", title, description: "Measuring…" })] });
	const roundTrip = Date.now() - sentAt;

	await interaction.editReply({
		embeds: [embed({ category: "info", title, description: statusLines(client, roundTrip) })],
	});
}

async function showSpecs(interaction: CommandInput): Promise<void> {
	await reply(interaction, {
		embeds: [
			embed({
				category: "info",
				title: "Hardware and runtime",
				description: linesOf(
					fact("System", `${osType()} (${platform()} ${arch()}), ${String(cpus().length)} cores`),
					hostLines(),
				),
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
				description: groupsOf(
					"An open source, multipurpose Discord bot written in TypeScript.",
					linesOf(reachLines(client), fact("Made by", instanceConfig().developer)),
				),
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
