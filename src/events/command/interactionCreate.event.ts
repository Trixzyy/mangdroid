import {
	type ChatInputCommandInteraction,
	type ContextMenuCommandInteraction,
	DiscordAPIError,
	Events,
	type Interaction,
	type MessageComponentInteraction,
	MessageFlags,
	type ModalSubmitInteraction,
	RESTJSONErrorCodes,
} from "discord.js";
import { acknowledge } from "@core/acknowledge";
import { botName } from "@core/brand";
import { parseCustomId } from "@core/button";
import { checkCommand, checkContextMenu, missingToRun } from "@core/checks";
import { type TestifyClient } from "@core/client";
import { ackPlanOf } from "@core/command";
import { reportDatabaseTrouble } from "@core/databaseDown";
import { answerFailure, runButton, runCommand, toError, UserFacingError } from "@core/errors";
import { ErrorThrottle } from "@core/errorThrottle";
import { defineEvent } from "@core/event";
import { readerLanguage, say } from "@core/language";
import { databaseBack } from "@database/connection";
import { markEconomyActive } from "@database/repositories/economyRepository";
import { logCommandUse, measured, recordCommandTime, recordRefusal } from "@lib/bot";
import { errorEmbed, refusalEmbed } from "@lib/discord";
import { mentionNoticesAfterCommand, NOTICE_COMMAND, noticeHint } from "@lib/notices";
import { commandIsOff, partIsOff } from "@testify/shared";

type Answerable =
	ChatInputCommandInteraction | ContextMenuCommandInteraction | MessageComponentInteraction | ModalSubmitInteraction;

/** A switched-off feature's button, command or action can still arrive from an old message or Discord's cached menu. */
async function refuseSwitchedOff(interaction: Answerable): Promise<void> {
	await interaction.reply({
		embeds: [refusalEmbed(say(readerLanguage(interaction), "featureOff", { bot: botName() }))],
		flags: MessageFlags.Ephemeral,
	});
}

/** What waits on a database that is away answers after the three seconds Discord gives, so it is not started. */
async function refusedWithoutDatabase(interaction: Answerable): Promise<boolean> {
	if (await databaseBack()) return false;

	await interaction.reply({
		embeds: [refusalEmbed(say(readerLanguage(interaction), "databaseDown"))],
		flags: MessageFlags.Ephemeral,
	});
	return true;
}

async function runContextMenu(client: TestifyClient, received: ContextMenuCommandInteraction): Promise<void> {
	const ack = acknowledge(received, { kind: "reply", ephemeral: true }, client.logger);
	if (client.contextMenus.get(received.commandName)?.defer === false) ack.hold();
	try {
		await answerContextMenu(client, ack.interaction);
	} finally {
		await ack.finish();
	}
}

async function answerContextMenu(client: TestifyClient, interaction: ContextMenuCommandInteraction): Promise<void> {
	const menu = client.contextMenus.get(interaction.commandName);
	if (!menu) {
		if (partIsOff(client.featuresOff, "menus", interaction.commandName)) await refuseSwitchedOff(interaction);
		return;
	}
	if (!interaction.inCachedGuild()) return;
	if (await refusedWithoutDatabase(interaction)) return;

	let refusal: Awaited<ReturnType<typeof checkContextMenu>>;
	try {
		refusal = await checkContextMenu(client, interaction, menu);
	} catch (error) {
		await answerFailure(interaction, error, client, menu.name);
		return;
	}
	if (refusal !== null) {
		await interaction.reply({ embeds: [refusalEmbed(refusal)], flags: MessageFlags.Ephemeral });
		return;
	}

	await runButton(
		interaction,
		async () => {
			if (menu.type === "user" && interaction.isUserContextMenuCommand()) await menu.run(interaction, client);
			if (menu.type === "message" && interaction.isMessageContextMenuCommand()) await menu.run(interaction, client);
		},
		client,
		menu.name,
	);
}

const autocompleteFailures = new ErrorThrottle();

/** The only `interactionCreate` listener. */
export default defineEvent({
	name: Events.InteractionCreate,
	async run(client, interaction: Interaction) {
		if (interaction.isAutocomplete()) {
			const command = client.commands.get(interaction.commandName);
			if (!command?.autocomplete) return;
			if (!(await databaseBack())) {
				await interaction.respond([]);
				return;
			}

			try {
				// A suggestion shows what the command would, such as a member's warnings, so it asks the same permission.
				const chosen = interaction.options.getSubcommand(false);
				const subcommand = command.subcommands?.find((candidate) => candidate.name === chosen);
				if ((await missingToRun(client, interaction, command, subcommand)).length > 0) {
					await interaction.respond([]);
					return;
				}

				await measured(client, interaction, async () => {
					await command.autocomplete?.(interaction, client);
				});
			} catch (error) {
				const command = interaction.commandName;

				// Discord drops a keystroke's interaction when the next one arrives, so an answer crossing it is routine.
				if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownInteraction) {
					const ageMs = Date.now() - interaction.createdTimestamp;
					client.logger.trace({ command, ageMs }, "[AUTOCOMPLETE] Answered an interaction that had already expired.");
				} else if (!reportDatabaseTrouble(client.logger, "AUTOCOMPLETE", error)) {
					// Every keystroke asks again, so one broken lookup would write a line a letter.
					const repeated = autocompleteFailures.repeats(command);
					if (repeated !== null) {
						client.logger.error(
							{ command, guildId: interaction.guildId, ...repeated, err: toError(error) },
							`[AUTOCOMPLETE_ERROR] The suggestions for /${command} failed.`,
						);
					}
				}
			}
			return;
		}

		if (interaction.isChatInputCommand()) {
			const command = client.commands.get(interaction.commandName);
			const subcommand = interaction.options.getSubcommand(false);
			const plan = command === undefined ? { ephemeral: true, defer: undefined } : ackPlanOf(command, subcommand);
			const ack = acknowledge(interaction, { kind: "reply", ephemeral: plan.ephemeral }, client.logger);
			if (plan.defer === false) ack.hold();
			if (plan.defer === true) await ack.deferNow();
			try {
				await answerCommand(client, ack.interaction, subcommand);
			} finally {
				await ack.finish();
			}
			return;
		}

		if (interaction.isContextMenuCommand()) {
			await runContextMenu(client, interaction);
			return;
		}

		if (!interaction.isMessageComponent() && !interaction.isModalSubmit()) return;

		const keepsMessage = interaction.isMessageComponent() || interaction.isFromMessage();
		const ack = acknowledge(
			interaction,
			{ kind: keepsMessage ? "update" : "reply", ephemeral: !keepsMessage },
			client.logger,
		);
		try {
			await answerComponent(client, ack.interaction);
		} finally {
			await ack.finish();
		}
	},
});

async function answerCommand(
	client: TestifyClient,
	interaction: ChatInputCommandInteraction,
	subcommand: string | null,
): Promise<void> {
	const command = client.commands.get(interaction.commandName);
	if (commandIsOff(client.featuresOff, interaction.commandName, subcommand)) {
		recordRefusal(client, interaction.commandName, "feature_off", "slash", interaction.guildId);
		await refuseSwitchedOff(interaction);
		return;
	}
	if (!command) {
		client.logger.warn(
			{ command: interaction.commandName },
			"[COMMAND] Received a slash command the bot does not have. Reload Discord if it was removed.",
		);
		return;
	}

	if (await refusedWithoutDatabase(interaction)) return;

	let refusal: Awaited<ReturnType<typeof checkCommand>>;
	try {
		refusal = await checkCommand(interaction, command, client);
	} catch (error) {
		await answerFailure(interaction, error, client, command.name, command);
		return;
	}
	if (refusal !== null) {
		recordRefusal(client, command.name, refusal.reason, "slash", interaction.guildId);
		await interaction.reply({ embeds: [refusalEmbed(refusal.failure)], flags: MessageFlags.Ephemeral });
		return;
	}

	const { ok, error, reference, durationMs } = await runCommand(interaction, command, client);
	recordCommandTime(durationMs, ok || error instanceof UserFacingError);
	logCommandUse(client, interaction, command, {
		surface: "slash",
		ok,
		reference,
		durationMs,
		channelId: interaction.channelId,
	});
	if (command.category === "economy" && interaction.guildId !== null) {
		markEconomyActive(interaction.guildId, interaction.user.id).catch((error: unknown) => {
			client.logger.debug({ err: toError(error) }, "[ECONOMY] Could not note an economy command for passive income.");
		});
	}
	mentionNoticesAfterCommand(interaction.user.id, client.logger, (unread) =>
		interaction.followUp({ embeds: [noticeHint(unread, `/${NOTICE_COMMAND}`)], flags: MessageFlags.Ephemeral }),
	);
}

async function answerComponent(
	client: TestifyClient,
	interaction: MessageComponentInteraction | ModalSubmitInteraction,
): Promise<void> {
	const { id, action, args } = parseCustomId(interaction.customId);
	const button = client.buttons.get(id);
	if (!button) {
		if (partIsOff(client.featuresOff, "buttons", id)) await refuseSwitchedOff(interaction);
		return;
	}

	if (button.ownerOnly === true && args.at(-1) !== interaction.user.id) {
		await interaction.reply({
			embeds: [errorEmbed(say(readerLanguage(interaction), "notYours"))],
			flags: MessageFlags.Ephemeral,
		});
		return;
	}

	if (await refusedWithoutDatabase(interaction)) return;
	await runButton(interaction, () => button.run(interaction, { client, action, args }), client, id);
}
