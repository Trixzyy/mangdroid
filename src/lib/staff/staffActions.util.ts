import { type Guild, PermissionsBitField } from "discord.js";
import { UserFacingError } from "@core/errors";
import { getStaffSettings, saveStaffSettings } from "@database/repositories/staffRepository";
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

export function staffOverviewOf(guild: Guild, settings: StaffSettings): StaffOverview {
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
	};
}

export async function readStaffOverview(guild: Guild): Promise<StaffOverview> {
	return staffOverviewOf(guild, normaliseStaff(await getStaffSettings(guild.id)));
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

function withoutGaps(actions: StaffPatch["actions"]): Partial<StaffSettings["actions"]> {
	return Object.fromEntries(Object.entries(actions ?? {}).filter(([, level]) => level !== undefined));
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
	};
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
