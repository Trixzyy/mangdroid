import { type Guild, PermissionsBitField } from "discord.js";
import { UserFacingError } from "@core/errors";
import { getStaffSettings, saveStaffSettings } from "@database/repositories/staffRepository";
import { listSuspensions } from "@database/repositories/staffRequestRepository";
import { missingToPost } from "@lib/discord/channels.util";
import { normaliseStaff } from "@lib/staff/staffAccess.util";
import {
	STAFF_ACTION_PERMISSION,
	STAFF_LEVELS,
	type StaffLevel,
	type StaffOverview,
	type StaffPatch,
	type StaffSettings,
} from "@testify/shared";

/** Every permission a staff level can stand in for, and Administrator, which holds them all. */
const STOOD_IN_FOR = [...new Set(["Administrator", ...Object.values(STAFF_ACTION_PERMISSION)])];

export function staffOverviewOf(
	guild: Guild,
	settings: StaffSettings,
	suspended: StaffOverview["suspended"] = [],
): StaffOverview {
	const top = guild.members.me?.roles.highest.position ?? 0;
	const named = [...new Set(STAFF_LEVELS.flatMap((level) => settings.levels[level]))];
	const roles = named.flatMap((roleId) => {
		const role = guild.roles.cache.get(roleId);
		return role === undefined ? [] : [role];
	});

	return {
		...settings,
		aboveBot: roles.filter((role) => role.position >= top).map((role) => role.id),
		stillHolding: roles.flatMap((role) => {
			const permissions = new PermissionsBitField(role.permissions)
				.toArray()
				.filter((name) => STOOD_IN_FOR.includes(name));
			return permissions.length === 0 ? [] : [{ roleId: role.id, permissions }];
		}),
		suspended,
	};
}

export async function readStaffOverview(guild: Guild): Promise<StaffOverview> {
	const [stored, suspensions] = await Promise.all([getStaffSettings(guild.id), listSuspensions(guild.id)]);
	return staffOverviewOf(
		guild,
		normaliseStaff(stored),
		suspensions.map((row) => ({ userId: row.userId, username: row.username, at: row.createdAt.toISOString() })),
	);
}

/** A role holds one level; giving it another takes it off the first, so a role's level is never two answers. */
export function withLevels(current: StaffSettings["levels"], changes: StaffPatch["levels"]): StaffSettings["levels"] {
	const next = { ...current };
	const moved = new Set<string>();
	for (const level of STAFF_LEVELS) {
		const given = changes?.[level];
		if (given === undefined) continue;
		next[level] = [...new Set(given)];
		for (const roleId of next[level]) moved.add(roleId);
	}
	for (const level of STAFF_LEVELS) {
		if (changes?.[level] !== undefined) continue;
		next[level] = next[level].filter((roleId) => !moved.has(roleId));
	}
	return next;
}

function withoutGaps<T>(given: Partial<Record<string, T | undefined>> | undefined): Partial<Record<string, T>> {
	return Object.fromEntries(Object.entries(given ?? {}).filter(([, value]) => value !== undefined));
}

function requestChannelProblem(guild: Guild, channelId: string): string | null {
	const channel = guild.channels.cache.get(channelId);
	if (!channel?.isTextBased()) return "Pick a text channel in this server for requests.";

	const missing = missingToPost(channel, ["EmbedLinks"]);
	return missing.length === 0 ? null : `I need ${missing.join(", ")} in <#${channelId}> to post requests there.`;
}

const hasRoles = (levels: StaffSettings["levels"]): boolean => STAFF_LEVELS.some((level) => levels[level].length > 0);

export async function applyStaffSettings(
	guild: Guild,
	patch: StaffPatch,
	updatedBy: string | null,
): Promise<StaffOverview> {
	const current = normaliseStaff(await getStaffSettings(guild.id));
	const levels = withLevels(current.levels, patch.levels);

	for (const level of STAFF_LEVELS) {
		for (const roleId of patch.levels?.[level] ?? []) {
			if (roleId === guild.id) throw new UserFacingError("Pick staff roles rather than @everyone.");
			const role = guild.roles.cache.get(roleId);
			if (role === undefined) throw new UserFacingError("One of those roles is not in this server.");
			if (role.managed) {
				throw new UserFacingError(`${role.name} belongs to an integration, so it cannot be a staff role.`);
			}
		}
	}

	const next: StaffSettings = {
		enabled: patch.enabled ?? current.enabled,
		levels,
		actions: { ...current.actions, ...withoutGaps(patch.actions) },
		limits: { ...current.limits, ...withoutGaps(patch.limits) },
		requestChannelId: patch.requestChannelId === undefined ? current.requestChannelId : patch.requestChannelId,
	};
	if (patch.requestChannelId) {
		const problem = requestChannelProblem(guild, patch.requestChannelId);
		if (problem !== null) throw new UserFacingError(problem);
	}
	if (patch.enabled === true && !hasRoles(levels)) {
		throw new UserFacingError("Give at least one level a role before turning staff levels on.");
	}

	await saveStaffSettings(guild.id, { ...next, enabled: next.enabled && hasRoles(levels) }, updatedBy);
	return readStaffOverview(guild);
}

export const LEVEL_NAMES: Readonly<Record<StaffLevel, string>> = {
	helper: "Helper",
	moderator: "Moderator",
	senior: "Senior moderator",
	admin: "Admin",
};
