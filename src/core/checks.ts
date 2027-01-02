import { PermissionFlagsBits, type PermissionResolvable, PermissionsBitField } from "discord.js";
import type { IconName } from "@config/icons";
import { type BotLanguage } from "@config/languages";
import { botName } from "@core/brand";
import { type TestifyClient } from "@core/client";
import { type Command, type CommandInput, type Subcommand, subcommandsOf, typedText } from "@core/command";
import { UserFacingError } from "@core/errors";
import { durationIn, eitherOf, permissionList, readerLanguage, say } from "@core/language";
import { findBlacklistEntry } from "@database/repositories/blacklistRepository";
import { disabledGlobally, disabledInGuild } from "@database/repositories/commandToggleRepository";
import { getMusicSettings } from "@database/repositories/musicSettingsRepository";
import { reportOwnerAttempt } from "@lib/bot/ownerAudit.util";
import { ownerContacts } from "@lib/bot/owners.util";
import { ageRestricted } from "@lib/discord/channels.util";
import { containsLink, linksBarred } from "@lib/moderation/contentFilter.util";
import { MUSIC_SYSTEM_SUBCOMMAND } from "@lib/music/music.constants";
import { musicRefusal, normaliseMusicSettings } from "@lib/music/musicSettings.util";
import { staffActionFor, staffCovers } from "@lib/staff/staffAccess.util";
import { judgeStaffAction } from "@lib/staff/staffLimits.util";
import { isAlwaysEnabled, type RefusalReason } from "@testify/shared";

interface TitledRefusal {
	icon?: IconName;
	title: string;
	message: string;
	fields?: { name: string; value: string }[];
	/** A refusal is a notice by default; `error` is for one that is final. */
	tone?: "notice" | "error";
}

type CheckFailure = string | TitledRefusal | null;

export function refusalText(refusal: string | TitledRefusal): string {
	if (typeof refusal === "string") return refusal;

	const fields = (refusal.fields ?? []).map((field) => `**${field.name}:** ${field.value}`);
	return [`**${refusal.title}**`, refusal.message, ...fields].join("\n");
}

export const OWNER_ONLY_REFUSAL = say("en", "ownerOnly");

const cooldowns = new Map<string, number>();

/** Manage Roles is not here: in one channel, Discord uses that flag for Manage Permissions. */
const HELD_PER_CHANNEL = [
	PermissionFlagsBits.ManageChannels,
	PermissionFlagsBits.ManageMessages,
	PermissionFlagsBits.ManageWebhooks,
	PermissionFlagsBits.SendPolls,
];

/** Deleting your own data is not something the blacklist takes away; the blacklist entry itself is never deleted. */
const OPEN_TO_THE_BLACKLISTED: ReadonlySet<string> = new Set(["delete-my-data"]);

export interface Refusal {
	failure: string | TitledRefusal;
	reason: RefusalReason;
}

export async function runChecks(
	interaction: CommandInput,
	command: Command,
	client: TestifyClient,
): Promise<CheckFailure> {
	return (await checkCommand(interaction, command, client))?.failure ?? null;
}

const refused = (reason: RefusalReason, failure: CheckFailure): Refusal | null =>
	failure === null ? null : { failure, reason };

export async function checkCommand(
	interaction: CommandInput,
	command: Command,
	client: TestifyClient,
): Promise<Refusal | null> {
	const language = readerLanguage(interaction);

	// First, so an attempt is recorded and refused whatever else would have stopped it.
	if (command.ownerOnly === true && !client.isOwner(interaction.user.id)) {
		await reportOwnerAttempt(client, interaction, command);
		return refused("owner_only", say(language, "ownerOnly"));
	}

	if (client.paused) return refused("paused", pausedRefusal(language));

	const blacklisted = await findBlacklistEntry(interaction.user.id);
	if (blacklisted && !OPEN_TO_THE_BLACKLISTED.has(command.name)) {
		return refused("blacklisted", blacklistRefusal(blacklisted, await ownerNames(client), language));
	}

	const switchedOff = await checkSwitchedOff(command.name, interaction.guildId, language);
	if (switchedOff !== null) return switchedOff;

	const subcommand = subcommandRun(interaction, command);
	if (subcommand === undefined) {
		const names = subcommandsOf(command).map((sub) => `\`${sub.name}\``);
		return refused("no_subcommand", say(language, "pickSubcommand", { subcommands: eitherOf(language, names) }));
	}

	const musicOff = await checkMusicSystem(interaction, command, subcommand);
	if (musicOff !== null) return refused("music", musicOff);

	if (command.guildOnly && !interaction.guild) {
		return refused("guild_only", say(language, "guildOnly"));
	}

	if (command.nsfw) {
		if (!ageRestricted(interaction.channel)) return refused("nsfw_only", say(language, "nsfwOnly"));
	}

	const lacks = await missingToRun(client, interaction, command, subcommand);
	if (lacks.length > 0) return refused("you_lack", lacking(language, "youNeed", lacks));

	if (command.botPermissions?.length && interaction.guild?.members.me) {
		const missing = interaction.guild.members.me.permissions.missing(new PermissionsBitField(command.botPermissions));
		if (missing.length > 0) {
			return refused("bot_lacks", lacking(language, "iNeed", missing));
		}
	}

	if (await barredLink(client, interaction, command, subcommand)) return refused("you_lack", say(language, "noLinks"));

	const cooling = refused("cooldown", checkCooldown(interaction, command, client, language));
	if (cooling !== null) return cooling;

	return staffLimit(client, interaction, command, subcommand?.name ?? null, language, interaction);
}

/** A member who may not post links cannot have the bot post one for them. */
async function barredLink(
	client: TestifyClient,
	interaction: CommandInput,
	command: Command,
	subcommand: Subcommand | null,
): Promise<boolean> {
	if (interaction.guildId === null || interaction.member === null || command.ownerOnly === true) return false;
	if ([...(command.permissions ?? []), ...(subcommand?.permissions ?? [])].length > 0) return false;
	if (!typedText(interaction, command).some(containsLink)) return false;

	return linksBarred(client, interaction.guildId, permissionsOf(interaction.member), roleIdsOf(interaction.member));
}

/**
 * The channel's overrides count, as they do in Discord, so a role's permission is not enough where it is taken away. Nor
 * is an override enough for what reaches the whole server: Manage Permissions in one channel is not Manage Roles.
 */
function missingPermissions(
	interaction: Pick<CommandInput, "member" | "memberPermissions">,
	command: Pick<Command, "permissions">,
	subcommand: Pick<Subcommand, "permissions"> | null | undefined,
): string[] {
	const needed = new PermissionsBitField([...(command.permissions ?? []), ...(subcommand?.permissions ?? [])]);
	if (needed.bitfield === 0n || interaction.member === null) return [];

	const serverWide = new PermissionsBitField(needed).remove(HELD_PER_CHANNEL);
	const everywhere = permissionsOf(interaction.member);
	const here = interaction.memberPermissions ?? everywhere;
	return [...new Set([...here.missing(needed), ...everywhere.missing(serverWide)])];
}

function lacking(language: BotLanguage, who: "youNeed" | "iNeed", missing: string[]): string {
	return say(language, who, { permissions: permissionList(language, missing) });
}

async function ownerNames(client: TestifyClient): Promise<string[]> {
	return (await ownerContacts(client)).map((owner) => owner.name);
}

function blacklistRefusal(
	entry: { reason: string; createdAt: Date },
	owners: readonly string[] = [],
	language: BotLanguage = "en",
): TitledRefusal {
	const since = Math.floor(new Date(entry.createdAt).getTime() / 1_000);
	const names = eitherOf(
		language,
		owners.map((name) => `**${name}**`),
	);
	const ask =
		owners.length === 0
			? say(language, "askOwner")
			: say(language, owners.length === 1 ? "askOne" : "askMany", { names });
	const bot = botName();

	return {
		icon: "cross",
		title: `${say(language, "blockedTitle", { bot })}`,
		message: say(language, "blocked", { bot }),
		fields: [
			{
				name: say(language, "blockedReason"),
				value: entry.reason.trim() === "" ? say(language, "blockedNoReason") : entry.reason,
			},
			{
				name: say(language, "blockedSince"),
				value: Number.isFinite(since)
					? `<t:${String(since)}:D> (<t:${String(since)}:R>)`
					: say(language, "blockedUnknown"),
			},
			{
				name: say(language, "blockedMistake"),
				value: `${ask}${say(language, "sentenceGap")}${say(language, "askOnly")}`,
			},
		],
		tone: "error",
	};
}

function pausedRefusal(language: BotLanguage): string {
	return say(language, "paused", { bot: botName() });
}

/** The gates a control anybody may press passes, since whoever posted it having passed them says nothing about them. */
export async function checkOpenControl(
	client: TestifyClient,
	who: { userId: string; guildId: string; locale?: string | null },
	command: string,
): Promise<CheckFailure> {
	const language = readerLanguage(who);
	if (client.paused) return pausedRefusal(language);

	const blacklisted = await findBlacklistEntry(who.userId);
	if (blacklisted) return blacklistRefusal(blacklisted, await ownerNames(client), language);

	return (await checkSwitchedOff(command, who.guildId, language))?.failure ?? null;
}

/** The gates a right-click action and its form pass: those of its command, then its own permissions and the bot's. */
export async function checkContextMenu(
	client: TestifyClient,
	interaction: {
		user: { id: string };
		guildId: string;
		locale?: string;
		memberPermissions: Readonly<PermissionsBitField>;
		appPermissions: Readonly<PermissionsBitField>;
		member?: CommandInput["member"];
	},
	menu: { switchedBy: string; permissions?: PermissionResolvable[]; botPermissions?: PermissionResolvable[] },
): Promise<CheckFailure> {
	const who = { userId: interaction.user.id, guildId: interaction.guildId, locale: interaction.locale ?? null };
	const refused = await checkOpenControl(client, who, menu.switchedBy);
	if (refused !== null) return refused;

	const language = readerLanguage(who);
	const missing = interaction.memberPermissions.missing(new PermissionsBitField(menu.permissions ?? []));
	const member = interaction.member ?? null;
	if (
		missing.length > 0 &&
		!(await coveredByStaff(client, interaction.guildId, member, menu.switchedBy, null, missing))
	) {
		return lacking(language, "youNeed", missing);
	}

	const botMissing = interaction.appPermissions.missing(new PermissionsBitField(menu.botPermissions ?? []));
	if (botMissing.length > 0) return lacking(language, "iNeed", botMissing);

	const command = client.commands.get(menu.switchedBy);
	const guild = client.guilds.cache.get(interaction.guildId);
	if (command === undefined || guild === undefined) return null;
	const limited = await staffLimit(client, { user: interaction.user, guild }, command, null, language, null);
	return limited?.failure ?? null;
}

/** The gates `/play` passes, for a control anybody may press to queue music. */
export async function checkMusicControl(
	client: TestifyClient,
	who: { userId: string; guildId: string; member: CommandInput["member"] },
): Promise<CheckFailure> {
	const refused = await checkOpenControl(client, who, "play");
	if (refused !== null) return refused;

	return musicGate(who.guildId, who.member);
}

/** Nobody bypasses a switch, the bot owner included. */
async function checkSwitchedOff(name: string, guildId: string | null, language: BotLanguage): Promise<Refusal | null> {
	if (isAlwaysEnabled(name)) return null;

	if ((await disabledGlobally()).includes(name)) {
		return refused("off_everywhere", {
			icon: "wrench",
			title: `${say(language, "maintenanceTitle")}`,
			message: say(language, "maintenance", { name }),
		});
	}

	if (guildId !== null && (await disabledInGuild(guildId)).includes(name)) {
		return refused("off_here", say(language, "offHere"));
	}

	return null;
}

/** Which subcommand was used: null for a command without them, undefined for a prefix run that named none it has. */
function subcommandRun(interaction: CommandInput, command: Command): Subcommand | null | undefined {
	if (command.subcommands === undefined) return null;

	let chosen: string | null;
	try {
		chosen = interaction.options.getSubcommand(false);
	} catch (error) {
		// The prefix reader throws on its first read when the words typed name no subcommand.
		if (error instanceof UserFacingError) return undefined;
		throw error;
	}

	return command.subcommands.find((subcommand) => subcommand.name === chosen) ?? null;
}

/** What somebody lacks for a command, once a staff level that covers it has been counted; empty when they may run it. */
export async function missingToRun(
	client: TestifyClient,
	interaction: Pick<CommandInput, "guildId" | "member" | "memberPermissions">,
	command: Pick<Command, "name" | "permissions">,
	subcommand: Pick<Subcommand, "name" | "permissions"> | null | undefined,
): Promise<string[]> {
	const missing = missingPermissions(interaction, command, subcommand);
	if (missing.length === 0) return missing;
	const covered = await coveredByStaff(
		client,
		interaction.guildId,
		interaction.member,
		command.name,
		subcommand?.name,
		missing,
	);
	return covered ? [] : missing;
}

/** Both shapes a member arrives in carry permissions, and only one of them is already a bitfield. */
function permissionsOf(member: NonNullable<CommandInput["member"]>): PermissionsBitField {
	return typeof member.permissions === "string"
		? new PermissionsBitField(BigInt(member.permissions))
		: new PermissionsBitField(member.permissions);
}

/** Counts a staff action against its taker's limit; past it the run becomes a request, or waits. */
async function staffLimit(
	client: TestifyClient,
	interaction: { user: { id: string }; guild: CommandInput["guild"] },
	command: Command,
	subcommand: string | null,
	language: BotLanguage,
	input: CommandInput | null,
): Promise<Refusal | null> {
	const guild = interaction.guild;
	if (client.featuresOff.has("anti-nuke") || guild === null || staffActionFor(command.name, subcommand) === null) {
		return null;
	}
	const member = await guild.members.fetch(interaction.user.id).catch(() => null);
	if (member === null) return null;

	const verdict = await judgeStaffAction({ client, input, command, subcommand, guild, member });
	switch (verdict.kind) {
		case "ok":
			return null;
		case "suspended":
			return refused("staff_suspended", say(language, "staffSuspended"));
		case "wait":
			return refused("staff_limit", say(language, "staffLimitWait"));
		case "asked":
			return refused("staff_limit", say(language, "staffLimitAsked", { channel: `<#${verdict.channelId}>` }));
	}
}

/** A staff level stands in for the one Discord permission its action covers, unless a host switched anti-nuke off. */
async function coveredByStaff(
	client: TestifyClient,
	guildId: string | null,
	member: CommandInput["member"],
	command: string,
	subcommand: string | null | undefined,
	missing: readonly string[],
): Promise<boolean> {
	if (client.featuresOff.has("anti-nuke") || member === null || staffActionFor(command, subcommand) === null)
		return false;
	return staffCovers({ guildId, roleIds: roleIdsOf(member), command, subcommand, missing });
}

/** A slash interaction hands roles back as a manager; a raw API member hands back the ids themselves. */
function roleIdsOf(member: CommandInput["member"]): string[] {
	if (member === null) return [];
	if (Array.isArray(member.roles)) return member.roles;

	return [...member.roles.cache.keys()];
}

/** The music system's switch and DJ roles, which Manage Server always passes. */
export async function musicGate(guildId: string, member: CommandInput["member"]): Promise<CheckFailure> {
	const settings = normaliseMusicSettings(await getMusicSettings(guildId));

	return musicRefusal(settings, {
		roleIds: roleIdsOf(member),
		manager: member !== null && permissionsOf(member).has(PermissionFlagsBits.ManageGuild),
	});
}

/** Gated here so no music command can forget it; `/music system` is the way back in. */
async function checkMusicSystem(
	interaction: CommandInput,
	command: Command,
	subcommand: Subcommand | null,
): Promise<CheckFailure> {
	if (command.category !== "music" || interaction.guildId === null) return null;
	if (subcommand?.name === MUSIC_SYSTEM_SUBCOMMAND) return null;

	return musicGate(interaction.guildId, interaction.member);
}

function checkCooldown(
	interaction: CommandInput,
	command: Command,
	client: TestifyClient,
	language: BotLanguage,
): CheckFailure {
	if (!command.cooldown || client.isOwner(interaction.user.id)) return null;

	// Per guild, because the features a cooldown protects are per guild.
	const key = `${interaction.guildId ?? "dm"}:${command.name}:${interaction.user.id}`;
	const now = Date.now();
	const readyAt = cooldowns.get(key) ?? 0;

	if (readyAt > now) return say(language, "cooldown", { time: durationIn(language, readyAt - now) });

	cooldowns.set(key, now + command.cooldown);
	if (cooldowns.size > 5_000) {
		for (const [entry, expiry] of cooldowns) if (expiry <= now) cooldowns.delete(entry);
	}

	return null;
}

/** Used by the tests. */
export function clearCooldowns(): void {
	cooldowns.clear();
}
