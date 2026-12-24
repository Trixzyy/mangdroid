import botNotices from "@commands/info/subcommands/botNotices.command";
import botStatsChannel from "@commands/info/subcommands/botStatsChannel.command";
import { instanceConfig } from "@config/instance";
import { botName } from "@core/brand";
import { type TestifyClient } from "@core/client";
import { asSubcommand, defineCommand, type CommandInput } from "@core/command";
import { projectLinkButtons } from "@lib/bot";
import { card, type ContainerMessage, iconFact, reply, row } from "@lib/discord";
import { discordTime, formatUptime } from "@lib/format";
import { healthLines, machineLines, processLines, reachLines } from "@lib/info";

/** What `/bot status` shows: every figure read from the running client, and said plainly when it is not there. */
export function statusCard(client: TestifyClient, roundTripMs: number | null, now = Date.now()): ContainerMessage {
	const connected = client.uptime;
	return card({
		category: "info",
		icon: "on",
		title: `${botName()} is up`,
		headline: [roundTripMs === null ? "Measuring…" : `**Answered in ${String(roundTripMs)}ms**`],
		sections:
			roundTripMs === null
				? []
				: [
						{
							lines: [
								healthLines(client, now),
								connected === null
									? "Not connected to Discord right now."
									: iconFact("globe", "Connected for", formatUptime(now - connected, now)),
								iconFact("play", "Started", discordTime(client.startedAt, "f")),
							],
						},
					],
	});
}

async function showStatus(interaction: CommandInput, client: TestifyClient): Promise<void> {
	const sentAt = Date.now();
	await reply(interaction, statusCard(client, null));
	await interaction.editReply(statusCard(client, Date.now() - sentAt));
}

async function showSpecs(interaction: CommandInput): Promise<void> {
	await reply(
		interaction,
		card({
			category: "info",
			icon: "settings",
			title: "Hardware and runtime",
			headline: [],
			sections: [
				{ title: "The machine", lines: [machineLines()] },
				{ title: "The bot on it", lines: [processLines()] },
			],
		}),
	);
}

async function showInfo(interaction: CommandInput, client: TestifyClient): Promise<void> {
	const avatar = client.user?.displayAvatarURL();
	await reply(
		interaction,
		card({
			category: "info",
			icon: "mango",
			title: botName(),
			headline: ["Moderation, levels, music, tickets and an economy, in one bot. `/help` lists everything."],
			thumbnail: avatar === undefined ? undefined : { url: avatar, description: `${botName()}'s avatar` },
			sections: [{ lines: [reachLines(client)] }, { lines: [healthLines(client)] }],
			hint: `Open source, and made by ${instanceConfig().developer}`,
			controls: [row(...projectLinkButtons())],
		}),
	);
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
		asSubcommand(botNotices),
		botStatsChannel,
	],
});
