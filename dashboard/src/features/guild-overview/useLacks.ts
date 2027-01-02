import {
	type AccessArea,
	type GuildOverview,
	type ReaderPermission,
	STAFF_ACTION_PERMISSION,
	type StaffAction,
} from "@testify/shared";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";

/** Whether the reader lacks a permission here; nothing is lacking until the overview has said, so the server decides. */
export function useLacks(guildId: string): (permission: ReaderPermission) => boolean {
	const held = useGuildOverview(guildId).data?.yourPermissions;
	return (permission) => held !== undefined && !held.includes(permission);
}

/** Whether the reader is known to hold a permission here, which a read that asks for it waits on. */
export function useHolds(guildId: string): (permission: ReaderPermission) => boolean {
	const held = useGuildOverview(guildId).data?.yourPermissions;
	return (permission) => held?.includes(permission) === true;
}

/** Whether the reader may take a staff action here, by permission or by staff level; undefined until the overview says. */
export function useMayAct(guildId: string, action: StaffAction): boolean | undefined {
	return useGuildOverview(guildId).data?.yourActions.includes(action);
}

/** Like `useLacks`, for actions a staff level can stand in for. */
export function useLacksAction(guildId: string): (action: StaffAction) => boolean {
	const held = useGuildOverview(guildId).data?.yourActions;
	return (action) => held !== undefined && !held.includes(action);
}

/** Set-up that punishes members later: a staff level counts for it only beside Manage Server, as the routes ask. */
export function useLacksSetting(guildId: string): (action: StaffAction) => boolean {
	const overview = useGuildOverview(guildId).data;
	return (action) => {
		if (overview === undefined) return false;
		const held = (name: string): boolean => overview.yourPermissions.some((permission) => permission === name);
		return !held(STAFF_ACTION_PERMISSION[action]) && !(overview.yourActions.includes(action) && held("ManageGuild"));
	};
}

/** Whether the reader may use this screen here; every screen until the overview says otherwise, so the server decides. */
export function useMayOpen(guildId: string): (area: AccessArea) => boolean {
	const areas = useGuildOverview(guildId).data?.yourAreas;
	return (area) => areas === null || areas === undefined || areas.includes(area);
}

/** The owner, the admins and the bot's owners decide who else may use a server's dashboard. */
export function mayGrant(overview: GuildOverview | undefined): boolean {
	return overview?.yourPermissions.includes("Administrator") === true;
}
