import {
	type ButtonInteraction,
	type InteractionEditReplyOptions,
	type InteractionReplyOptions,
	MessageFlags,
	MessageFlagsBitField,
	type MessageFlagsResolvable,
} from "discord.js";
import { botName } from "@core/brand";
import { checkCommand } from "@core/checks";
import { type TestifyClient } from "@core/client";
import { type CommandInput } from "@core/command";
import { runCommand } from "@core/errors";
import { readerLanguage, say } from "@core/language";
import { logCommandUse } from "@lib/bot/commandLog.util";
import { DashboardOptions } from "@lib/bot/commandRunner.util";
import { recordCommandTime } from "@lib/bot/performance.util";
import { refusalEmbed } from "@lib/discord/embeds.util";
import { commandIsOff } from "@testify/shared";

/** Running a command from a button on a panel: the command answers in a private message of its own, under the panel. */

export interface CommandToRun {
	command: string;
	subcommand: string | null;
}

/** The press as a command run. The press itself is already answered, so every answer is a follow-up. */
export function commandInputFrom(
	press: ButtonInteraction,
	client: TestifyClient,
	{ command, subcommand }: CommandToRun,
): CommandInput {
	let deferred = false;
	let answer: string | null = null;

	const answerWith = async (options: InteractionReplyOptions): Promise<unknown> => {
		const flags = new MessageFlagsBitField((options.flags ?? 0) as MessageFlagsResolvable);
		const sent = await press.followUp({ ...options, flags: flags.add(MessageFlags.Ephemeral).bitfield });
		answer ??= sent.id;
		return sent;
	};

	return {
		id: press.id,
		user: press.user,
		member: press.member,
		memberPermissions: press.memberPermissions,
		guild: press.guild,
		guildId: press.guildId,
		channel: press.channel,
		client: press.client,
		commandName: command,
		locale: press.locale,
		options: new DashboardOptions(client, press.guild, [], subcommand, {}),
		get deferred() {
			return deferred;
		},
		get replied() {
			return answer !== null;
		},
		get ephemeral() {
			return deferred || answer !== null ? true : null;
		},
		deferReply: () => {
			deferred = true;
			return Promise.resolve();
		},
		reply: answerWith,
		followUp: answerWith,
		editReply: (options) => {
			const edit: InteractionEditReplyOptions = typeof options === "string" ? { content: options } : options;
			if (answer === null) return answerWith(edit as InteractionReplyOptions);
			return press.editReply({ ...edit, message: answer });
		},
		fetchReply: () => Promise.resolve({ id: answer ?? press.message.id }),
	};
}

/** Asks everything `/command` would ask first. The press must have been answered with `deferUpdate`. */
export async function runFromButton(press: ButtonInteraction, client: TestifyClient, run: CommandToRun): Promise<void> {
	const input = commandInputFrom(press, client, run);
	const command = client.commands.get(run.command);
	if (command === undefined || commandIsOff(client.featuresOff, run.command, run.subcommand)) {
		await input.reply({ embeds: [refusalEmbed(say(readerLanguage(press), "featureOff", { bot: botName() }))] });
		return;
	}
	const refusal = await checkCommand(input, command, client);
	if (refusal !== null) {
		await input.reply({ embeds: [refusalEmbed(refusal.failure)] });
		return;
	}
	const started = Date.now();
	const { ok } = await runCommand(input, command, client);
	const durationMs = Date.now() - started;
	recordCommandTime(durationMs, ok);
	logCommandUse(client, input, command, { surface: "slash", ok, durationMs, channelId: press.channelId });
}
