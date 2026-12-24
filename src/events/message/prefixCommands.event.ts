import { instanceConfig } from "@config/instance";
import { botName } from "@core/brand";
import { checkCommand } from "@core/checks";
import { chosenSubcommand, givenOptions } from "@core/command";
import { answerFailure, runCommand, toError } from "@core/errors";
import { readerLanguage, say } from "@core/language";
import { defineMessageHandler } from "@core/message";
import { parseMessage, PrefixInteraction } from "@core/prefix";
import { databaseLost } from "@database/connection";
import { markEconomyActive } from "@database/repositories/economyRepository";
import { getPrefixConfig } from "@database/repositories/prefixRepository";
import { logCommandUse, recordCommandTime, recordPrefixRun, recordRefusal } from "@lib/bot";
import { canReplyWithEmbed, refusalEmbed, replyTemporarily } from "@lib/discord";
import { mentionNoticesAfterCommand, NOTICE_COMMAND, noticeHint } from "@lib/notices";
import { commandIsOff } from "@testify/shared";

export default defineMessageHandler({
	name: "prefixCommands",
	order: 10,
	// The one handler with somebody waiting on it, who is told the database is away.
	withoutDatabase: true,
	async run(message, client) {
		const botId = client.user?.id;
		if (botId === undefined) return;

		// A direct message has no server to have configured anything.
		const config =
			message.guild === null
				? { prefix: instanceConfig().defaultPrefix, isEnabled: true }
				: await getPrefixConfig(message.guild.id);

		if (!config.isEnabled) return;

		const prefix = config.prefix;
		const parsed = parseMessage(message.content, prefix, botId);
		if (parsed === null) return;

		// An alias can point at a subcommand, whose name goes back on the front of the arguments.
		const [name = parsed.name, subcommand] = (client.aliases.get(parsed.name) ?? parsed.name).split(" ");
		const args = subcommand === undefined ? parsed.args : [subcommand, ...parsed.args];

		// `commandIsOff` matches only a name a feature declares, so what is counted is never free text.
		const lowered = name.toLowerCase();
		if (commandIsOff(client.featuresOff, lowered, args[0]?.toLowerCase())) {
			recordRefusal(client, lowered, "feature_off", "prefix", message.guildId);
			const refusal = say(readerLanguage({ guild: message.guild }), "featureOff", { bot: botName() });
			await replyTemporarily(client, message, refusalEmbed(refusal));
			return true;
		}

		const command = client.commands.get(name);
		if (!command) return;

		client.logger.debug({ command: command.name, user: message.author.id }, "[PREFIX] Running a prefix command.");

		if (databaseLost()) {
			const refusal = say(readerLanguage({ guild: message.guild }), "databaseDown");
			await replyTemporarily(client, message, refusalEmbed(refusal));
			return true;
		}

		const interaction = new PrefixInteraction(message, command, args, parsed.name);
		await interaction.options.prepare();

		let refusal: Awaited<ReturnType<typeof checkCommand>>;
		try {
			refusal = await checkCommand(interaction, command, client);
		} catch (error) {
			await answerFailure(interaction, error, client, command.name, command);
			return true;
		}
		if (refusal !== null) {
			recordRefusal(client, command.name, refusal.reason, "prefix", message.guildId);
			// A message cannot be private, so the refusal clears itself rather than staying in the channel.
			await replyTemporarily(client, message, refusalEmbed(refusal.failure));
			return true;
		}

		const started = Date.now();
		const { ok, error } = await runCommand(interaction, command, client);
		const durationMs = Date.now() - started;
		recordCommandTime(durationMs, ok);
		logCommandUse(client, interaction, command, {
			surface: "prefix",
			ok,
			durationMs,
			channelId: message.guild === null ? null : message.channelId,
			prefix,
			typed: `${parsed.prefix ?? `@${client.user?.username ?? "mention"} `}${parsed.name}`,
		});
		recordPrefixRun(client, message, {
			command: command.name,
			subcommand: chosenSubcommand(interaction, command),
			options: givenOptions(interaction, command),
			durationMs,
			ok,
			error,
		});
		if (command.category === "economy" && message.guildId !== null) {
			markEconomyActive(message.guildId, message.author.id).catch((error: unknown) => {
				client.logger.debug({ err: toError(error) }, "[ECONOMY] Could not note an economy command for passive income.");
			});
		}
		// A message cannot be private, so the hint clears itself like a refusal. One nobody could see is not given, or it
		// would be marked as given.
		if (canReplyWithEmbed(message)) {
			mentionNoticesAfterCommand(message.author.id, client.logger, (unread) =>
				replyTemporarily(client, message, noticeHint(unread, `${prefix}${NOTICE_COMMAND}`)),
			);
		}
		return true;
	},
});
