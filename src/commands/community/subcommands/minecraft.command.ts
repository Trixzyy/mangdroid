import { z } from "zod";
import { defineCommand } from "@core/command";
import { icon } from "@core/emoji";
import { UserFacingError } from "@core/errors";
import { embed, groupsOf, iconFact, linesOf, reply } from "@lib/discord";
import { blockquote, escapeMarkdown, formatNumber, truncate } from "@lib/format";
import { fetchJson } from "@lib/infra";

const statusSchema = z.object({
	online: z.boolean(),
	ip: z.string().optional(),
	port: z.number().optional(),
	hostname: z.string().optional(),
	version: z.string().optional(),
	software: z.string().optional(),
	players: z
		.object({ online: z.number(), max: z.number(), list: z.array(z.object({ name: z.string() })).optional() })
		.optional(),
	motd: z.object({ clean: z.array(z.string()) }).optional(),
	icon: z.string().optional(),
});

export default defineCommand({
	name: "minecraft",
	description: "Checks the status of a Minecraft server.",
	category: "community",
	cooldown: 5_000,
	options: [
		{ name: "address", description: "The server address.", type: "string", required: true, takesLinks: true },
		{
			name: "edition",
			description: "Java or Bedrock.",
			type: "string",
			choices: [
				{ name: "java", value: "java" },
				{ name: "bedrock", value: "bedrock" },
			],
		},
	],

	async run(interaction) {
		await interaction.deferReply();

		const address = interaction.options.getString("address", true).trim();
		const edition = interaction.options.getString("edition") ?? "java";
		const base = edition === "bedrock" ? "https://api.mcsrvstat.us/bedrock/3" : "https://api.mcsrvstat.us/3";

		const status = await fetchJson("mcsrvstat", `${base}/${encodeURIComponent(address)}`, statusSchema);
		if (!status.online) {
			throw new UserFacingError(`**${escapeMarkdown(address)}** appears to be offline or does not exist.`);
		}
		// Whoever runs the server writes these, so a link in them is shown as text rather than under the bot's name.
		const motd = escapeMarkdown(status.motd?.clean.join("\n").trim() ?? "");

		await reply(interaction, {
			embeds: [
				embed({
					category: "community",
					title: escapeMarkdown(status.hostname ?? address),
					description: groupsOf(
						`${icon("on")} **${formatNumber(status.players?.online ?? 0)}** of ${formatNumber(status.players?.max ?? 0)} players online`,
						motd === "" ? null : blockquote(truncate(motd, 500)),
						linesOf(
							iconFact("globe", "Address", `${escapeMarkdown(status.ip ?? address)}:${String(status.port ?? 25_565)}`),
							iconFact("tag", "Version", escapeMarkdown(status.version ?? "")),
							iconFact("settings", "Software", escapeMarkdown(status.software ?? "")),
						),
					),
					footer: `${edition} edition`,
				}),
			],
		});
	},
});
