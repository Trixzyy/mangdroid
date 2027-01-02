import { randomBytes } from "node:crypto";
import { isNativeError } from "node:util/types";
import {
	type ContextMenuCommandInteraction,
	DiscordAPIError,
	EmbedBuilder,
	HTTPError,
	MessageFlags,
	RESTJSONErrorCodes,
} from "discord.js";
import { theme } from "@config/theme";
import { answeredAfter } from "@core/answered";
import { type ComponentInteraction } from "@core/button";
import { type TestifyClient } from "@core/client";
import { type Command, type CommandInput, chosenSubcommand, dispatch, givenOptions } from "@core/command";
import { databaseDown, reportDatabaseDown } from "@core/databaseDown";
import { ErrorThrottle } from "@core/errorThrottle";
import { readerLanguage, say } from "@core/language";
import { scrubSecrets } from "@core/logRing";
import { reportStorageFull } from "@core/storageFull";
import { formatMs } from "@core/terminal";
import { withGuildTheme } from "@core/theme";
import { triageRow } from "@lib/bot/errorTriage.util";
import { postToLogChannel } from "@lib/bot/logChannel.util";
import { codeBlock, logAuthor, loggedOptionsText, loggedUser, whoAndWhere } from "@lib/bot/logFields.util";
import { measured } from "@lib/bot/shardlens.util";
import { embed } from "@lib/discord/embeds.util";
import { STATUS_LIMITS } from "@testify/shared";

/** Anything the bot can answer privately: a command on either surface, a button or form, a right-click action. */
type Answerable = CommandInput | ComponentInteraction | ContextMenuCommandInteraction;

/** Throw this when the user needs to read the message — a bad argument, not enough money, a missing role. */
export class UserFacingError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "UserFacingError";
	}
}

export class ServiceError extends Error {
	constructor(
		readonly service: string,
		override readonly cause: unknown,
		/** The HTTP status the service answered with, when it answered at all. */
		readonly status: number | null = null,
	) {
		super(`${service} is not responding`);
		this.name = "ServiceError";
	}

	/** No answer, a limit or a 5xx is the service's to put right; any other answer means the bot's request is wrong. */
	get theirs(): boolean {
		return this.status === null || this.status === 429 || this.status >= 500;
	}
}

/** A required setting is missing, so a feature cannot run at all. */
export class SetupError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "SetupError";
	}
}

/** Never throws itself, since it runs inside the handlers that catch everything else. */
export function toError(value: unknown): Error {
	// `isNativeError` knows one thrown inside `/eval`'s own context, whose `Error` is another class.
	if (value instanceof Error || isNativeError(value)) return value;
	if (typeof value !== "object" || value === null) return new Error(String(value));

	try {
		return new Error(JSON.stringify(value));
	} catch {
		// A cycle or a BigInt inside it, which JSON cannot write.
		return new Error(Object.prototype.toString.call(value));
	}
}

function failureEmbed(message: string, title?: string): EmbedBuilder {
	const built = new EmbedBuilder().setColor(theme.colours.error);
	return title === undefined
		? built.setDescription(`${theme.emoji.error} ${message}`)
		: built.setDescription(`### ${theme.emoji.error} ${title}\n${message}`);
}

/** Why a failure was Discord's side and not a bug: an interaction that expired or was answered, or Discord erroring. */
export type DiscordHiccup = "expired" | "answered" | "unavailable" | "timeout";

export function discordHiccup(error: unknown): DiscordHiccup | null {
	if (error instanceof DiscordAPIError) {
		if (error.code === RESTJSONErrorCodes.UnknownInteraction) return "expired";
		if (error.code === RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged) return "answered";
		return error.status >= 500 ? "unavailable" : null;
	}
	if (error instanceof HTTPError) return error.status >= 500 ? "unavailable" : null;
	if (error instanceof Error && error.name === "AbortError") return "timeout";
	return null;
}

const HICCUP_LOG_EVERY_MS = 60_000;
const hiccupsLogged = new Map<DiscordHiccup, { at: number; held: number }>();

/** One line a minute per kind, with how many were held back, so an outage reads as one line rather than hundreds. */
function noteHiccup(client: TestifyClient, kind: DiscordHiccup, error: unknown, label: string, now = Date.now()): void {
	const last = hiccupsLogged.get(kind);
	if (last !== undefined && now - last.at < HICCUP_LOG_EVERY_MS) {
		last.held += 1;
		return;
	}
	hiccupsLogged.set(kind, { at: now, held: 0 });
	client.logger.warn(
		{ err: toError(error), kind, command: label, heldBack: last?.held ?? 0 },
		"[INTERACTION] Discord did not take an answer. This is Discord's side or a slow reply, not a bug in the command.",
	);
}

/** Used by the tests, so one case's throttle never reaches the next. */
export function resetHiccups(): void {
	hiccupsLogged.clear();
}

/** Six characters somebody can read out in a bug report, and that find the failure in the log. */
function errorReference(): string {
	return randomBytes(4).readUInt32BE(0).toString(36).toUpperCase().padStart(6, "0").slice(-6);
}

interface RunOutcome {
	ok: boolean;
	/** Set only for an unexpected failure, which is the one kind written to the log with a reference. */
	reference: string | null;
	/** What the command threw, undefined when it finished. */
	error: unknown;
	/** How long the reader waited for the first answer. */
	durationMs: number;
}

/** Runs a command so the user always gets an answer, and says whether it finished cleanly. */
export async function runCommand(
	interaction: CommandInput,
	command: Command,
	client: TestifyClient,
): Promise<RunOutcome> {
	const started = Date.now();
	try {
		await measured(client, interaction, () =>
			withGuildTheme(interaction.guildId, () => dispatch(interaction, command, client)),
		);
		const durationMs = answeredAfter(interaction, started);
		noteSlow(client, interaction, command, durationMs);
		return { ok: true, reference: null, error: undefined, durationMs };
	} catch (error) {
		const durationMs = answeredAfter(interaction, started);
		const reference = await reportFailure(interaction, error, client, { label: command.name, command, durationMs });
		return { ok: false, reference, error, durationMs };
	}
}

/** For a failure before the command itself, such as a check that could not be read, which still deserves an answer. */
export async function answerFailure(
	interaction: Answerable,
	error: unknown,
	client: TestifyClient,
	label: string,
	command?: Command,
): Promise<void> {
	await reportFailure(interaction, error, client, { label, command });
}

export async function runButton(
	interaction: ComponentInteraction | ContextMenuCommandInteraction,
	handler: () => Promise<void>,
	client: TestifyClient,
	label: string,
): Promise<void> {
	const started = Date.now();
	try {
		await measured(client, interaction, () => withGuildTheme(interaction.guildId, handler));
	} catch (error) {
		await reportFailure(interaction, error, client, { label, durationMs: Date.now() - started });
	}
}

interface Attempt {
	/** The command's name, a button's id or a right-click action's name. */
	label: string;
	command?: Command | undefined;
	durationMs?: number;
}

/** The command with the subcommand that was picked, such as `ticket setup`. */
function fullName(input: CommandInput, command: Command): string {
	const subcommand = chosenSubcommand(input, command);
	return subcommand === null ? command.name : `${command.name} ${subcommand}`;
}

function surfaceOf(interaction: Answerable): "slash" | "prefix" | "button" | "menu" {
	if ("replyBriefly" in interaction) return "prefix";
	if ("customId" in interaction) return "button";
	return "targetId" in interaction ? "menu" : "slash";
}

/** Who ran what, where and for how long, as fields, so a search of the log finds every line about one of them. */
function attemptFields(interaction: Answerable, { label, command, durationMs }: Attempt) {
	return {
		// Only a command's own input is ever handed over with a command.
		command: command === undefined ? label : fullName(interaction as CommandInput, command),
		surface: surfaceOf(interaction),
		userId: interaction.user.id,
		guildId: interaction.guildId,
		channelId: interaction.channel?.id ?? null,
		...(durationMs === undefined ? {} : { durationMs }),
	};
}

const slow = new ErrorThrottle();

function noteSlow(client: TestifyClient, interaction: CommandInput, command: Command, durationMs: number): void {
	if (durationMs < STATUS_LIMITS.commandSlowMs) return;
	const repeated = slow.repeats(command.name);
	if (repeated === null) return;

	const fields = attemptFields(interaction, { label: command.name, command, durationMs });
	client.logger.warn(
		{ ...fields, ...repeated },
		`[COMMAND] /${fields.command} took ${formatMs(durationMs)} to answer.`,
	);
}

async function reportFailure(
	interaction: Answerable,
	error: unknown,
	client: TestifyClient,
	attempt: Attempt,
): Promise<string | null> {
	const { label, command } = attempt;
	const fields = attemptFields(interaction, attempt);

	if (error instanceof UserFacingError || error instanceof SetupError) {
		if (error instanceof SetupError)
			client.logger.warn(
				{ ...fields, err: error },
				"[SETUP] Something could not run because a setting is missing or wrong. The error says which one.",
			);
		await tell(interaction, failureEmbed(error.message));
		return null;
	}

	if (error instanceof ServiceError) {
		const context = { ...fields, service: error.service, status: error.status, err: error };
		if (error.theirs) {
			client.logger.warn(
				context,
				"[SERVICE] An outside service did not answer, so what needed it failed. It usually comes back on its own.",
			);
		} else {
			client.logger.error(
				context,
				"[SERVICE_ERROR] An outside service refused a request, or its answer changed. Check its API key, then its API.",
			);
		}
		await tell(interaction, failureEmbed(say(readerLanguage(interaction), "serviceDown", { service: error.service })));
		return null;
	}

	if (databaseDown(error)) {
		reportDatabaseDown(client.logger, label, error);
		await tell(interaction, failureEmbed(say(readerLanguage(interaction), "databaseDown")));
		return null;
	}

	if (reportStorageFull(client.logger, label, error)) {
		await tell(interaction, failureEmbed(say(readerLanguage(interaction), "storageFull")));
		return null;
	}

	const hiccup = discordHiccup(error);
	if (hiccup !== null) {
		noteHiccup(client, hiccup, error, label);
		if (hiccup !== "expired") await tell(interaction, failureEmbed(say(readerLanguage(interaction), "hiccup")));
		return null;
	}

	const reference = errorReference();
	client.logger.error(
		{ reference, ...fields, err: toError(error) },
		`[COMMAND_ERROR] ${command === undefined ? `The ${label} ${fields.surface}` : `/${fields.command}`} failed. Its reference is ${reference}.`,
	);
	const language = readerLanguage(interaction);
	const doing =
		command === undefined
			? say(language, "failureDoing")
			: say(language, "failureRunning", { command: `\`/${label}\`` });
	await tell(
		interaction,
		failureEmbed(say(language, "failure", { what: doing, reference }), say(language, "failureTitle")),
	);
	// After the answer, since a channel at Discord's rate limit would hold this up past the three seconds a reply has.
	const channelId = client.env.CHANNEL_ERROR_LOG;
	if (channelId !== undefined) {
		await postToLogChannel(client, channelId, {
			embeds: [errorLogEmbed({ ...attempt, reference, interaction, error: toError(error) })],
			components: [triageRow(null)],
		});
	}
	return reference;
}

/** Somewhere only the person who asked can see: never over a public reply, and never over a button's message. */
export async function tell(interaction: Answerable, embed: EmbedBuilder): Promise<void> {
	const privately = { embeds: [embed], flags: MessageFlags.Ephemeral } as const;

	try {
		if ("replyBriefly" in interaction && typeof interaction.replyBriefly === "function") {
			await interaction.replyBriefly(embed);
		} else if (!interaction.deferred && !interaction.replied) {
			await interaction.reply(privately);
		} else if (interaction.deferred && interaction.ephemeral === true) {
			await interaction.editReply({ embeds: [embed] });
		} else {
			// A public "thinking…" would show the error to the channel, so it goes; a button's update keeps its message.
			if (interaction.deferred && interaction.ephemeral === false) await interaction.deleteReply?.();
			await interaction.followUp(privately);
		}
	} catch {
		// The interaction expired or was already answered elsewhere, so there is nobody left to tell.
	}
}

interface FailureReport extends Attempt {
	reference: string;
	interaction: Answerable;
	error: Error;
}

/** The stack without the lines inside libraries, which filled the field before one of the bot's own was reached. */
function ownFrames(error: Error): string {
	const lines = (error.stack ?? error.message).split("\n");
	return lines.filter((line) => !/^\s+at .*(?:node_modules|node:)/.test(line)).join("\n");
}

/** What the operator's error channel shows for one failure: what ran, for whom, where, and the stack. */
function errorLogEmbed(report: FailureReport): EmbedBuilder {
	const { interaction, error, command } = report;
	const user = loggedUser(interaction.user);

	let title = `Button failed · ${report.label}`;
	const fields = [
		{ name: "Reference", value: `\`${report.reference}\``, inline: true },
		...(report.durationMs === undefined ? [] : [{ name: "Took", value: formatMs(report.durationMs), inline: true }]),
		...whoAndWhere(interaction),
	];

	// Only `runCommand` passes a command, and it only ever has a command's input.
	if (command !== undefined) {
		const input = interaction as CommandInput;
		title = `Command failed · /${fullName(input, command)}`;

		const options = givenOptions(input, command);
		if (options.length > 0) fields.push({ name: "Options", value: loggedOptionsText(options), inline: false });
	} else if ("targetId" in interaction) {
		title = `Right-click action failed · ${report.label}`;
	} else if ("customId" in interaction) {
		fields.push({ name: "Custom ID", value: `\`${interaction.customId}\``, inline: false });
	}

	fields.push({ name: "Stack", value: codeBlock(ownFrames(error), 1_000), inline: false });

	return embed({
		colour: theme.colours.error,
		author: logAuthor(user),
		icon: "cross",
		title: `${title}`,
		description: `**${error.name}:** ${scrubSecrets(error.message).slice(0, 500)}`,
		fields,
		thumbnail: user.avatarUrl,
		footer: `Reference ${report.reference}`,
	});
}
