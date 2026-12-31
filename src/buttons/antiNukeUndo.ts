import { ButtonStyle, type Guild, MessageFlags, PermissionFlagsBits } from "discord.js";
import { customId, defineButton } from "@core/button";
import { type TestifyClient } from "@core/client";
import { toError, UserFacingError } from "@core/errors";
import { findIncident } from "@database";
import {
	ANTI_UNDO_ID,
	lostLines,
	planLines,
	planUndo,
	readAntiNuke,
	standDown,
	tell,
	undoIncident,
	undoneMessage,
} from "@lib/antiNuke";
import { button, embed, row } from "@lib/discord";
import { escapeMarkdown } from "@lib/format";
import { planIsEmpty } from "@testify/shared";

const UNDOABLE = new Set(["contained", "reported", "interrupted"]);

/** The press may come from the owner's direct messages, so it is judged in the incident's own server. */
async function serverFor(client: TestifyClient, guildId: string | undefined, userId: string): Promise<Guild> {
	const guild = guildId === undefined ? undefined : client.guilds.cache.get(guildId);
	if (guild === undefined) throw new UserFacingError("I am no longer in that server.");
	if (guild.ownerId === userId) return guild;

	const member = await guild.members.fetch(userId).catch(() => null);
	if (member?.permissions.has(PermissionFlagsBits.Administrator) !== true) {
		throw new UserFacingError("Only the server's owner or somebody with Administrator can undo an attack.");
	}
	return guild;
}

export default defineButton({
	id: ANTI_UNDO_ID,

	async run(interaction, { client, action, args }) {
		if (!interaction.isButton()) return;
		const [guildId, incidentId] = args;
		const guild = await serverFor(client, guildId, interaction.user.id);
		const server = `**${escapeMarkdown(guild.name)}**`;

		if (action === "calm") {
			const ended = await standDown(client, guild, interaction.user.username);
			await interaction.reply({
				content: ended ? `The alarm in ${server} is stood down.` : `The alarm in ${server} had already ended.`,
				flags: MessageFlags.Ephemeral,
			});
			return;
		}
		const incident = incidentId === undefined ? null : await findIncident(guild.id, incidentId);
		if (incident === null) throw new UserFacingError("That incident has expired, so there is nothing left to undo.");

		if (!UNDOABLE.has(incident.status)) {
			const done =
				incident.status === "undone"
					? `This was already undone by ${escapeMarkdown(incident.undoneByName ?? "somebody")}.`
					: "I am still dealing with this one. Try again in a minute.";
			throw new UserFacingError(done);
		}

		const plan = planUndo(incident);
		if (action === "plan") {
			const lines = planLines(plan);
			const lost = lostLines(plan);
			await interaction.reply({
				embeds: [
					embed({
						category: "moderation",
						icon: "shield",
						title: "Undo this attack?",
						description:
							`In ${server}.\n\n` +
							(lines.length === 0
								? "There is nothing I can put back."
								: lines.map((line) => `• ${escapeMarkdown(line)}`).join("\n")) +
							(lost.length === 0
								? ""
								: `\n\n**Cannot be put back**\n${lost.map((line) => `• ${escapeMarkdown(line)}`).join("\n")}`),
					}),
				],
				components: planIsEmpty(plan)
					? []
					: [
							row(
								button({
									id: customId(ANTI_UNDO_ID, "run", guild.id, incident.id),
									label: "Undo now",
									style: ButtonStyle.Danger,
								}),
							),
						],
				flags: MessageFlags.Ephemeral,
				allowedMentions: { parse: [] },
			});
			return;
		}

		if (action !== "run") return;
		await interaction.update({
			embeds: [
				embed({
					category: "moderation",
					icon: "shield",
					title: "Undoing…",
					description: `I am putting back what I can in ${server}, and will post what I did where the alert went.`,
				}),
			],
			components: [],
		});

		// An undo can take minutes, far past what Discord waits for, so it runs on after the press is answered.
		void (async () => {
			try {
				const outcome = await undoIncident(client, guild, incident.id, {
					id: interaction.user.id,
					name: interaction.user.username,
				});
				if (outcome.kind === "refused") return;
				await tell(
					client,
					guild,
					await readAntiNuke(guild.id),
					undoneMessage(outcome.lines, `by ${escapeMarkdown(interaction.user.username)}`),
				);
			} catch (error) {
				client.logger.warn({ err: toError(error), guildId: guild.id }, "[ANTI_NUKE] An undo could not run.");
			}
		})();
	},
});
