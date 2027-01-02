import { type Message } from "discord.js";
import { MINUTE_MS } from "@config/constants";
import { instanceConfig } from "@config/instance";
import { botName } from "@core/brand";
import { checkCommand } from "@core/checks";
import { type TestifyClient } from "@core/client";
import { chosenSubcommand, givenOptions } from "@core/command";
import { answerFailure, runCommand, toError, UserFacingError } from "@core/errors";
import { permissionList, readerLanguage, say } from "@core/language";
import { defineMessageHandler } from "@core/message";
import { parseMessage, PrefixInteraction } from "@core/prefix";
import { databaseLost } from "@database/connection";
import { markEconomyActive } from "@database/repositories/economyRepository";
import { getPrefixConfig } from "@database/repositories/prefixRepository";
import { logCommandUse, recordCommandTime, recordPrefixRun, recordRefusal } from "@lib/bot";
import { canReplyWithEmbed, missingToReply, refusalEmbed, replyTemporarily } from "@lib/discord";
import { TimedCache } from "@lib/infra";
import { mentionNoticesAfterCommand, NOTICE_COMMAND, noticeHint } from "@lib/notices";
import { commandIsOff } from "@testify/shared";

/** One direct message a minute for each person and channel, however many commands they type there. */
const told = new TimedCache<unknown>(MINUTE_MS, 1_000);

/** Run where its answer cannot land, a command would act on somebody and say nothing, so whoever typed it is told instead. */
async function explainPrivately(client: TestifyClient, message: Message): Promise<void> {
	if (!message.inGuild()) return;
	const { author, channel } = message;
	const missing = missingToReply(channel);
	if (missing.length === 0) return;

	const language = readerLanguage({ guild: message.guild });
	const permissions = permissionList(language, missing);
	const reason = say(language, "cannotAnswerIn", { channel: channel.toString(), permissions });
	await told.get(`${channel.id}:${author.id}`, () =>
		author.send({ embeds: [refusalEmbed(reason)] }).catch((error: unknown) => {
			client.logger.debug(
				{ err: toError(error) },
				"[PREFIX] Could not say in a direct message why a command did not run. Theirs may be closed.",
			);
		}),
	);
}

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
		if (commandIsOff(client.featuresOff, lowered, (subcommand ?? parsed.args[0]?.value)?.toLowerCase())) {
			recordRefusal(client, lowered, "feature_off", "prefix", message.guildId);
			const refusal = say(readerLanguage({ guild: message.guild }), "featureOff", { bot: botName() });
			await replyTemporarily(client, message, refusalEmbed(refusal));
			return true;
		}

		const command = client.commands.get(name);
		if (!command) return;

		client.logger.debug({ command: command.name, userId: message.author.id }, "[PREFIX] Running a prefix command.");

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
		// Asked last, so an attempt at an owner-only command is still refused and kept as one.
		const unanswerable = refusal === null && !canReplyWithEmbed(message);
		if (refusal !== null || unanswerable) {
			recordRefusal(client, command.name, refusal?.reason ?? "bot_lacks", "prefix", message.guildId);
			// A message cannot be private, so the refusal clears itself rather than staying in the channel.
			if (refusal === null) await explainPrivately(client, message);
			else await replyTemporarily(client, message, refusalEmbed(refusal.failure));
			return true;
		}

		const { ok, error, reference, durationMs } = await runCommand(interaction, command, client);
		recordCommandTime(durationMs, ok || error instanceof UserFacingError);
		logCommandUse(client, interaction, command, {
			surface: "prefix",
			ok,
			reference,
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
