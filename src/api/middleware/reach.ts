import { PermissionFlagsBits, PermissionsBitField, type PermissionsString } from "discord.js";
import { type Context } from "hono";
import { createMiddleware } from "hono/factory";
import { type ApiBindings, guildOf, readerOf } from "@api/context";
import { badRequest, forbidden, notInGuild } from "@api/errors";
import { botName } from "@core/brand";
import { say } from "@core/language";
import { humanisePermission } from "@lib/format";
import { grantProblem } from "@lib/roles";
import { type StaffRights, staffRights, takeStaffTurn as countStaffTurn } from "@lib/staff";
import { STAFF_ACTION_PERMISSION, STAFF_LIMITS, type StaffAction } from "@testify/shared";

/** Nothing on the web may reach further than its person could in Discord itself, whatever a request says. */

const SNOWFLAKE = /^\d{17,20}$/;

/** Whether the person reading holds a permission in this server; a bot owner, who need not be a member, always does. */
export function holdsPermission(context: Context<ApiBindings>, ...flags: bigint[]): boolean {
	return context.get("isOwner") === true || context.get("member")?.permissions.has(flags) === true;
}

/** The permission the matching Discord command asks for; a bot owner, who need not be a member, is not asked. */
export function demandPermission(context: Context<ApiBindings>, ...flags: bigint[]): void {
	if (!holdsPermission(context, ...flags)) {
		const names = new PermissionsBitField(flags).toArray().map(humanisePermission).join(" and ");
		throw forbidden("missing_permission", `You need the ${names} permission in that server to do that.`);
	}
}

export function requirePermission(...flags: bigint[]): ReturnType<typeof createMiddleware<ApiBindings>> {
	return createMiddleware<ApiBindings>(async (context, next) => {
		demandPermission(context, ...flags);
		await next();
	});
}

/** What the reader may do by permission or staff level, read once a request; a bot owner may do everything. */
export async function readerRights(context: Context<ApiBindings>): Promise<StaffRights> {
	const known = context.get("rights");
	if (known !== undefined) return known;

	const member = readerOf(context);
	const standing = context.get("isOwner") === true ? "may" : "lacks";
	const rights =
		member === undefined
			? { standing: () => standing, byLevel: () => false }
			: await staffRights(context.get("client"), member);
	context.set("rights", rights);
	return rights;
}

export async function mayAct(context: Context<ApiBindings>, action: StaffAction): Promise<boolean> {
	return (await readerRights(context)).standing(action) === "may";
}

/** What the matching command asks, where a staff level can stand in for its permission; any one of several is enough. */
export async function demandStaffAction(context: Context<ApiBindings>, ...actions: StaffAction[]): Promise<void> {
	const { standing } = await readerRights(context);
	const found = actions.map((action) => standing(action));
	if (found.includes("may")) return;
	if (found.includes("suspended")) throw forbidden("staff_suspended", say("en", "staffSuspended"));

	const names = [...new Set(actions.map((action) => humanisePermission(STAFF_ACTION_PERMISSION[action])))].join(" or ");
	throw forbidden(
		"missing_permission",
		`You need the ${names} permission in that server, or a staff level that covers it, to do that.`,
	);
}

export function requireStaffAction(...actions: StaffAction[]): ReturnType<typeof createMiddleware<ApiBindings>> {
	return createMiddleware<ApiBindings>(async (context, next) => {
		await demandStaffAction(context, ...actions);
		await next();
	});
}

/**
 * Set-up that punishes members later. A level counts here only beside Manage Server, as in Discord: otherwise a helper
 * given the screen could have the bot time out, kick or ban for them.
 */
export function requireStaffSetting(action: StaffAction): ReturnType<typeof createMiddleware<ApiBindings>> {
	return createMiddleware<ApiBindings>(async (context, next) => {
		await demandStaffAction(context, action);
		const name = STAFF_ACTION_PERMISSION[action] as PermissionsString;
		if (!holdsPermission(context, PermissionFlagsBits[name])) {
			demandPermission(context, PermissionFlagsBits.ManageGuild);
		}
		await next();
	});
}

/**
 * The permission the matching command declares for the bot itself, asked before the route acts; without it Discord
 * refuses the call halfway through, after the person on the other end may already have been told.
 */
export function requireBotPermission(...flags: bigint[]): ReturnType<typeof createMiddleware<ApiBindings>> {
	return createMiddleware<ApiBindings>(async (context, next) => {
		const me = context.get("guild")?.members.me ?? null;
		if (me?.permissions.has(flags) !== true) {
			const names = new PermissionsBitField(flags).toArray().map(humanisePermission).join(" and ");
			throw forbidden(
				"bot_missing_permission",
				`${botName()} needs the ${names} permission in this server to do that.`,
			);
		}
		await next();
	});
}

/**
 * The suspension and the ten-minute limits the staff commands keep, asked right before the route acts so a refused form
 * costs nobody a turn. Past the limit the web only refuses: a request for approval is a command run again, which a form
 * is not.
 */
export async function takeStaffTurn(context: Context<ApiBindings>, action: StaffAction, times = 1): Promise<void> {
	const member = readerOf(context);
	if (member === undefined || context.get("client").featuresOff.has("anti-nuke")) return;

	const turn = await countStaffTurn({ guild: guildOf(context), member, action, times });
	if (turn.kind === "suspended") throw forbidden("staff_suspended", say("en", "staffSuspended"));
	if (turn.kind !== "full") return;
	throw forbidden(
		"staff_limit",
		turn.left === 0
			? say("en", "staffLimitWait")
			: `That is more than you may do in ${String(STAFF_LIMITS.windowMinutes)} minutes. You have ${String(turn.left)} left.`,
	);
}

interface Named {
	channels: string[];
	targets: string[];
	roles: string[];
}

/** Deeper than any form the page sends, and shallow enough that a hostile body cannot exhaust the stack. */
const MAX_DEPTH = 16;

/** Voice channels the bot renames or moves people through and never posts in; every other voice chat takes posts. */
const NEVER_POSTED = new Set(["memberChannelId", "botChannelId", "lobbyChannelId"]);

/** Snowflakes under a key naming a channel or a role, at any depth; a singular channel key is somewhere the bot posts. */
function collect(value: unknown, key: string, found: Named, depth = 0): Named {
	if (depth > MAX_DEPTH) throw badRequest("That request is nested too deeply.");

	if (Array.isArray(value)) {
		for (const item of value) collect(item, key, found, depth + 1);
	} else if (typeof value === "object" && value !== null) {
		for (const [inner, child] of Object.entries(value)) collect(child, inner, found, depth + 1);
	} else if (typeof value === "string" && SNOWFLAKE.test(value)) {
		if (/channel|category/i.test(key)) {
			found.channels.push(value);
			if (!key.endsWith("Ids") && !NEVER_POSTED.has(key)) found.targets.push(value);
		} else if (/role/i.test(key)) {
			found.roles.push(value);
		}
	}

	return found;
}

/**
 * Every channel and role a write names must be in this server, and a channel must be one its person can see — and post
 * in, where the bot will post — so a hand-written request cannot aim the bot at another server or a hidden channel.
 */
export const requireReach = createMiddleware<ApiBindings>(async (context, next) => {
	if (context.req.method === "GET" || context.req.method === "HEAD") {
		await next();
		return;
	}

	const guild = context.get("guild");
	if (guild === undefined) throw notInGuild();

	let body: unknown = null;
	try {
		// Read as bytes first: Hono keeps the first form read, and bytes rebuilt from decoded text break an uploaded picture.
		await context.req.arrayBuffer();
		body = await context.req.json();
	} catch {
		// An unreadable body is the route's own `parseBody` to refuse, with the message it always gives.
	}

	const named = collect(body, "", { channels: [], targets: [], roles: [] });
	const member = readerOf(context);

	for (const id of named.channels) {
		const channel = guild.channels.cache.get(id);
		if (channel === undefined) throw badRequest("That channel is not in this server.");

		const allowed = member?.permissionsIn(channel);
		if (allowed !== undefined && !allowed.has(PermissionFlagsBits.ViewChannel)) {
			throw forbidden(
				"channel_out_of_reach",
				"You cannot see that channel yourself, so you cannot point the bot at it.",
			);
		}
		const postsHere = named.targets.includes(id) && channel.isTextBased();
		if (allowed !== undefined && postsHere && !allowed.has(PermissionFlagsBits.SendMessages)) {
			throw forbidden(
				"channel_out_of_reach",
				// Named, since a form can hold several, and only here, past the check that they can see it.
				`You cannot post in #${channel.name} yourself, so the bot cannot post there for you.`,
			);
		}
	}

	for (const id of named.roles) {
		if (!guild.roles.cache.has(id)) throw badRequest("That role is not in this server.");
	}

	await next();
});

/** Refuses the whole write if any role in it is one the caller could not give out themselves. */
export function requireGrantable(
	context: Context<ApiBindings>,
	roleIds: readonly string[],
	rule: typeof grantProblem = grantProblem,
): void {
	const guild = context.get("guild");
	if (guild === undefined) throw notInGuild();
	const member = readerOf(context);

	for (const roleId of roleIds) {
		const problem = rule(member, roleId, guild);
		if (problem !== null) throw forbidden("role_out_of_reach", problem);
	}
}
