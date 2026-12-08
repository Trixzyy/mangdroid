import { type EconomyCooldownKey } from "@config/constants";
import { defineCommand, inGuild } from "@core/command";
import { type EconomyAccount } from "@database/models/economy.schema";
import { requireAccount } from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { embed, reply } from "@lib/discord";
import { petEffects, petWait } from "@lib/economy";
import { formatDuration } from "@lib/format";

const TRACKED: {
	key: EconomyCooldownKey;
	label: string;
	emoji: string;
	field: keyof EconomyAccount;
	command: string;
}[] = [
	{ key: "daily", label: "Daily reward", emoji: "\u{1f4c5}", field: "lastDaily", command: "/daily" },
	{ key: "work", label: "Work", emoji: "\u{1f4bc}", field: "lastWorked", command: "/work" },
	{ key: "rob", label: "Rob", emoji: "\u{1f978}", field: "lastRobbed", command: "/rob" },
	{ key: "heist", label: "Heist", emoji: "\u{1f3ad}", field: "lastHeist", command: "/heist" },
	{ key: "beg", label: "Beg", emoji: "\u{1f450}", field: "lastBegged", command: "/beg" },
	{ key: "fish", label: "Fish", emoji: "\u{1f3a3}", field: "lastFished", command: "/gather fish" },
	{ key: "hunt", label: "Hunt", emoji: "\u{1f3f9}", field: "lastHunted", command: "/gather hunt" },
	{ key: "scout", label: "Scout", emoji: "\u{1f9ed}", field: "lastScouted", command: "/gather scout" },
];

export default defineCommand({
	name: "cooldowns",
	description: "Shows your active economy cooldowns.",
	category: "economy",
	private: true,
	guildOnly: true,

	async run(interaction) {
		const guild = inGuild(interaction);
		const account = await requireAccount(guild.id, interaction.user.id);
		const tuning = await getTuning(guild.id);
		const now = Date.now();
		const pet = petEffects(account.pet, now, tuning.petStrength);

		const fields = TRACKED.map((entry) => {
			const last = account[entry.field];
			const readyAt = last instanceof Date ? last.getTime() + petWait(entry.key, tuning, pet) : 0;
			const remaining = readyAt - now;

			return {
				name: `${entry.emoji} ${entry.label}`,
				value:
					remaining > 0
						? `\u23f3 ${formatDuration(remaining)}\n\`${entry.command}\``
						: `\u2705 Ready\n\`${entry.command}\``,
				inline: true,
			};
		});

		await reply(interaction, {
			embeds: [
				embed({
					category: "economy",
					title: "Your cooldowns",
					description: "When each economy command is next available.",
					fields,
				}),
			],
		});
	},
});
