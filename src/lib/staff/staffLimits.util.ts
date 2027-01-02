import {
	type BaseInteraction,
	type Guild,
	type GuildMember,
	PermissionFlagsBits,
	type PermissionsBitField,
	type PermissionsString,
} from "discord.js";
import { MINUTE_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { type Command, type CommandInput, dispatch, givenOptions } from "@core/command";
import { icon } from "@core/emoji";
import { toError, UserFacingError } from "@core/errors";
import { readerLanguage, say } from "@core/language";
import { type RequestArgs } from "@database/models/staffRequest.schema";
import {
	countStrikes,
	createStaffRequest,
	dropStaffRequest,
	findSuspension,
	setRequestMessage,
	type StaffRequest,
	suspendStaff,
} from "@database/repositories/staffRequestRepository";
import { DashboardInteraction, optionsFor, serialiseReply } from "@lib/bot/commandRunner.util";
import { escapeMarkdown } from "@lib/format/format.util";
import { STAFF_SETTINGS } from "@lib/staff/staff.constants";
import { levelAllows, readStaffSettings, staffActionFor } from "@lib/staff/staffAccess.util";
import { staffRequestPost, suspensionPost } from "@lib/staff/staffRequestPost.util";
import {
	DEFAULT_STAFF,
	isLimitedAction,
	type LimitedAction,
	levelReaches,
	type StaffAction,
	STAFF_ACTION_PERMISSION,
	STAFF_LIMITS,
	staffLevelOf,
	type StaffSettings,
} from "@testify/shared";

const WINDOW_MS = STAFF_LIMITS.windowMinutes * MINUTE_MS;

/** Each person's recent actions, keyed `guildId:userId:action`; a restart forgets them, which errs towards letting staff work. */
export class ActionCounter {
	readonly #hits = new Map<string, number[]>();

	count(key: string, now: number): number {
		const recent = (this.#hits.get(key) ?? []).filter((at) => now - at < WINDOW_MS);
		if (recent.length === 0) this.#hits.delete(key);
		else this.#hits.set(key, recent);
		return recent.length;
	}

	record(key: string, now: number): void {
		this.count(key, now);
		this.#hits.set(key, [...(this.#hits.get(key) ?? []), now]);
	}

	clear(): void {
		this.#hits.clear();
	}
}

const counter = new ActionCounter();

export function clearStaffCounts(): void {
	counter.clear();
}

const roleIdsOf = (member: GuildMember): string[] => [...member.roles.cache.keys()];

function isAdmin(member: GuildMember, settings: StaffSettings): boolean {
	return (
		member.permissions.has(PermissionFlagsBits.Administrator) ||
		staffLevelOf(roleIdsOf(member), settings.levels) === "admin"
	);
}

/** How many of an action this person may take in the window; 0 means it is not counted. */
export function limitFor(settings: StaffSettings, action: LimitedAction, admin: boolean): number {
	const limit = settings.limits[action];
	return admin ? limit * STAFF_LIMITS.adminMultiplier : limit;
}

/** Whether this member could take the action at all: Discord's own permission, or a staff level that reaches it. */
export function mayTake(member: GuildMember, settings: StaffSettings, action: StaffAction): boolean {
	if (member.permissions.has(STAFF_ACTION_PERMISSION[action] as PermissionsString)) return true;
	return levelAllows(settings, roleIdsOf(member), action);
}

export type StaffStanding = "may" | "lacks" | "suspended";

/** What a member may do outside the commands, read once and asked as the commands would ask it. */
export interface StaffRights {
	/** `here` is what they hold in the channel, for a control inside one. */
	standing: (action: StaffAction, here?: Readonly<PermissionsBitField>) => StaffStanding;
	/** Whether a staff level allows it, leaving Discord's own permissions out; never while suspended. */
	byLevel: (action: StaffAction) => boolean;
}

/** No level counts where the host switched anti-nuke off, which levels belong to. */
export async function staffRights(client: TestifyClient, member: GuildMember): Promise<StaffRights> {
	const { guild } = member;
	const settings = client.featuresOff.has("anti-nuke") ? DEFAULT_STAFF : await readStaffSettings(guild.id);
	const suspended =
		settings.enabled && guild.ownerId !== member.id && (await findSuspension(guild.id, member.id)) !== null;

	return {
		standing(action, here) {
			const held = here?.has(STAFF_ACTION_PERMISSION[action] as PermissionsString) === true;
			if (!held && !mayTake(member, settings, action)) return "lacks";
			return suspended ? "suspended" : "may";
		},
		byLevel: (action) => !suspended && levelAllows(settings, roleIdsOf(member), action),
	};
}

/** Refuses a press by somebody who could not run the command it stands for; `refusal` is for whoever never could. */
export async function requireStaffPress(
	client: TestifyClient,
	interaction: Pick<BaseInteraction<"cached">, "member" | "memberPermissions" | "locale">,
	action: StaffAction,
	refusal: string,
): Promise<void> {
	const standing = (await staffRights(client, interaction.member)).standing(action, interaction.memberPermissions);
	if (standing === "suspended") throw new UserFacingError(say(readerLanguage(interaction), "staffSuspended"));
	if (standing === "lacks") throw new UserFacingError(refusal);
}

/** Another member of staff, at the requester's level or above and able to take the action themselves. */
export function mayApprove(
	approver: GuildMember,
	request: Pick<StaffRequest, "requesterId" | "level" | "action">,
	settings: StaffSettings,
): boolean {
	if (approver.id === request.requesterId) return false;
	if (approver.guild.ownerId === approver.id || approver.permissions.has(PermissionFlagsBits.Administrator))
		return true;
	if (!mayTake(approver, settings, request.action)) return false;
	if (request.level === null) return true;

	const held = staffLevelOf(roleIdsOf(approver), settings.levels);
	return held !== null && levelReaches(held, request.level);
}

/** The run's arguments as ids and plain values, which is what a later run from the request is handed. */
export function replayArgs(input: CommandInput, command: Command, subcommand: string | null): RequestArgs {
	const args: RequestArgs = {};
	for (const option of optionsFor(command, subcommand)) {
		try {
			const { name } = option;
			const value =
				option.type === "user"
					? input.options.getUser(name)?.id
					: option.type === "role"
						? input.options.getRole(name)?.id
						: option.type === "channel"
							? input.options.getChannel(name)?.id
							: option.type === "string"
								? input.options.getString(name)
								: option.type === "integer"
									? input.options.getInteger(name)
									: option.type === "number"
										? input.options.getNumber(name)
										: option.type === "boolean"
											? input.options.getBoolean(name)
											: null;
			if (value !== null && value !== undefined) args[name] = value;
		} catch {
			// An option that cannot be read is left out, and the run from the request will say what it needs.
		}
	}
	return args;
}

function summaryOf(input: CommandInput, command: Command, subcommand: string | null): string {
	const head = subcommand === null ? `/${command.name}` : `/${command.name} ${subcommand}`;
	const given = givenOptions(input, command).map((option) => `${option.name}: ${option.value ?? "(hidden)"}`);
	return [head, ...given].join("\n").slice(0, 1_500);
}

export type StaffTurn = { kind: "ok" } | { kind: "suspended" } | { kind: "full"; left: number };

/** Counts an action, `times` over for one taken on several people at once; past the limit none of it is counted. */
export async function takeStaffTurn(options: {
	guild: Guild;
	member: GuildMember;
	action: StaffAction;
	times?: number;
	now?: number;
}): Promise<StaffTurn> {
	const { guild, member, action, times = 1, now = Date.now() } = options;
	if (guild.ownerId === member.id) return { kind: "ok" };

	const settings = await readStaffSettings(guild.id);
	if (!settings.enabled) return { kind: "ok" };
	if ((await findSuspension(guild.id, member.id)) !== null) return { kind: "suspended" };
	if (!isLimitedAction(action)) return { kind: "ok" };

	const limit = limitFor(settings, action, isAdmin(member, settings));
	if (limit === 0) return { kind: "ok" };

	const key = `${guild.id}:${member.id}:${action}`;
	const left = Math.max(0, limit - counter.count(key, now));
	if (times > left) return { kind: "full", left };

	for (let taken = 0; taken < times; taken += 1) counter.record(key, now);
	return { kind: "ok" };
}

export type LimitVerdict =
	{ kind: "ok" } | { kind: "suspended" } | { kind: "wait" } | { kind: "asked"; channelId: string };

/** Counts a staff action, and past the limit turns it into a request posted for approval. */
export async function judgeStaffAction(options: {
	client: TestifyClient;
	/** Null for a right-click action, which cannot be run again from a request, so past the limit it is only refused. */
	input: CommandInput | null;
	command: Command;
	subcommand: string | null;
	guild: Guild;
	member: GuildMember;
	now?: number;
}): Promise<LimitVerdict> {
	const { client, input, command, subcommand, guild, member } = options;
	const action = staffActionFor(command.name, subcommand);
	if (action === null) return { kind: "ok" };

	const now = options.now ?? Date.now();
	const times = Object.hasOwn(STAFF_SETTINGS, command.name) ? 0 : 1;
	const turn = await takeStaffTurn({ guild, member, action, times, now });
	if (turn.kind !== "full") return turn;
	if (!isLimitedAction(action)) return { kind: "wait" };

	const settings = await readStaffSettings(guild.id);
	const channelId = settings.requestChannelId;
	const channel = channelId === null ? undefined : guild.channels.cache.get(channelId);
	if (input === null || !channel?.isSendable()) return { kind: "wait" };

	const request = await createStaffRequest({
		guildId: guild.id,
		requesterId: member.id,
		requesterName: member.user.username,
		level: staffLevelOf(roleIdsOf(member), settings.levels),
		action,
		command: command.name,
		subcommand,
		args: replayArgs(input, command, subcommand),
		summary: summaryOf(input, command, subcommand),
		expiresAt: new Date(now + STAFF_LIMITS.requestMinutes * MINUTE_MS),
	});

	try {
		const posted = await channel.send(staffRequestPost(request, { kind: "pending" }));
		await setRequestMessage(request.id, channel.id, posted.id);
	} catch (error) {
		client.logger.warn(
			{ err: toError(error), guildId: guild.id, channelId: channel.id },
			"[STAFF] Could not post an approval request. Check I can post in the request channel.",
		);
		await dropStaffRequest(request.id);
		return { kind: "wait" };
	}
	return { kind: "asked", channelId: channel.id };
}

/** Runs an approved request as its requester, provided they could still take the action. */
export async function runApprovedRequest(
	client: TestifyClient,
	guild: Guild,
	request: StaffRequest,
): Promise<{ ok: boolean; lines: string[] }> {
	const command = client.commands.get(request.command);
	const requester = await guild.members.fetch(request.requesterId).catch(() => null);
	if (command === undefined) return { ok: false, lines: ["That command no longer exists."] };
	if (requester === null) return { ok: false, lines: ["They have left the server."] };

	const settings = await readStaffSettings(guild.id);
	if ((await findSuspension(guild.id, requester.id)) !== null) {
		return { ok: false, lines: ["They have been suspended since they asked."] };
	}
	if (!mayTake(requester, settings, request.action)) {
		return { ok: false, lines: ["They can no longer take this action."] };
	}

	// The option getters read the cache only, so anybody the request names is fetched first.
	for (const option of optionsFor(command, request.subcommand)) {
		const id = request.args[option.name];
		if (option.type === "user" && typeof id === "string") await client.users.fetch(id).catch(() => null);
	}

	const interaction = new DashboardInteraction(client, command, requester.user, guild, {
		guildId: guild.id,
		subcommand: request.subcommand,
		args: request.args,
	});
	try {
		await dispatch(interaction, command, client);
	} catch (error) {
		if (error instanceof UserFacingError) return { ok: false, lines: [error.message] };
		client.logger.error({ err: toError(error), guildId: guild.id }, "[STAFF_ERROR] An approved request failed to run.");
		return { ok: false, lines: ["Something went wrong running it."] };
	}

	const lines = interaction.captured.flatMap(serialiseReply).flatMap((output) => {
		if (output.kind === "text") return [output.content];
		if (output.kind === "dropped") return [];
		return [
			[output.title, output.description].filter((part) => part !== null).join(" — "),
			...output.fields.map((field) => `${field.name}: ${field.value}`),
		].filter((line) => line !== "");
	});
	return { ok: true, lines: lines.slice(0, 8) };
}

/** After a refusal or an expiry: a third in the hour suspends the person who asked, and says so where requests go. */
export async function countStrike(client: TestifyClient, guild: Guild, request: StaffRequest): Promise<boolean> {
	const since = new Date(Date.now() - STAFF_LIMITS.strikeWindowMinutes * MINUTE_MS);
	const strikes = await countStrikes(guild.id, request.requesterId, since);
	if (strikes < STAFF_LIMITS.strikesToSuspend) return false;

	const reason = `${String(strikes)} of their requests were refused or ran out within the hour.`;
	if (!(await suspendStaff(guild.id, request.requesterId, request.requesterName, reason))) return false;

	const suspended = { userId: request.requesterId, username: request.requesterName, reason };
	const channel = request.channelId === null ? undefined : guild.channels.cache.get(request.channelId);
	if (channel?.isSendable() === true) {
		await channel.send(suspensionPost(suspended)).catch((error: unknown) => {
			client.logger.warn({ err: toError(error), guildId: guild.id }, "[STAFF] Could not post a suspension notice.");
		});
	}
	const owner = await guild.fetchOwner().catch(() => null);
	await owner
		?.send(
			`${icon("cross")} In **${escapeMarkdown(guild.name)}**, ${escapeMarkdown(request.requesterName)} can no longer use the moderation commands. ${reason}`,
		)
		.catch(() => null);
	return true;
}
