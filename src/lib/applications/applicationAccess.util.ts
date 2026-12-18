import { type Guild, type GuildMember, PermissionFlagsBits } from "discord.js";
import { type TestifyClient } from "@core/client";
import { findSuspension } from "@database/repositories/staffRequestRepository";
import { readStaffSettings } from "@lib/staff/staffAccess.util";
import {
	type ApplicationConfig,
	levelReaches,
	REVIEW_ACTIONS,
	type ReviewAction,
	type ReviewerAccess,
	staffLevelOf,
} from "@testify/shared";

/**
 * Who may review applications, worked out live from the staff levels on every request: Manage Server, the server's owner
 * and the bot's owners may do everything, and anybody else only what their staff level reaches. It opens nothing else.
 */

export interface Reviewer {
	access: ReviewerAccess;
	/** Null for a bot owner who is not in the server. */
	member: GuildMember | null;
}

function allowed(
	config: Pick<ApplicationConfig, "interviews">,
	can: (action: ReviewAction) => boolean,
): ReviewerAccess["can"] {
	return Object.fromEntries(
		REVIEW_ACTIONS.map((action) => [action, can(action) && (action !== "interview" || config.interviews)]),
	) as ReviewerAccess["can"];
}

export function managerAccess(config: Pick<ApplicationConfig, "interviews">): ReviewerAccess {
	return { level: null, manager: true, can: allowed(config, () => true) };
}

/** Null for anybody who may not so much as read the inbox, which every route answers the same way. */
export async function reviewerOf(
	client: TestifyClient,
	guild: Guild,
	userId: string,
	config: Pick<ApplicationConfig, "enabled" | "interviews" | "levels">,
): Promise<Reviewer | null> {
	const member = await guild.members.fetch(userId).catch(() => null);

	if (client.isOwner(userId)) return { access: managerAccess(config), member };
	if (member === null) return null;
	if (member.id === guild.ownerId || member.permissions.has(PermissionFlagsBits.ManageGuild)) {
		return { access: managerAccess(config), member };
	}

	// Staff levels belong to the staff feature; with it off, or applications off, only managers review.
	if (!config.enabled || client.featuresOff.has("anti-nuke")) return null;
	const staff = await readStaffSettings(guild.id);
	if (!staff.enabled) return null;

	const level = staffLevelOf([...member.roles.cache.keys()], staff.levels);
	if (level === null || !levelReaches(level, config.levels.view)) return null;
	// Somebody suspended from the bot's moderation commands is not trusted with applications either.
	if ((await findSuspension(guild.id, member.id)) !== null) return null;

	return {
		access: { level, manager: false, can: allowed(config, (action) => levelReaches(level, config.levels[action])) },
		member,
	};
}
