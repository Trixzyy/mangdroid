import { type Guild, type GuildMember, type Role } from "discord.js";
import { getLevelSettings } from "@database/repositories/levelRepository";
import { normaliseSettings } from "@lib/levelling/levelling.util";

/** The role whose colours a member's cards take: only one staff chose, read from Discord so it follows the role. */

export interface CardRole {
	name: string;
	/** One to three `#rrggbb` colours, in the order Discord shows them. */
	colours: string[];
}

const hex = (colour: number): string => `#${colour.toString(16).padStart(6, "0")}`;

/** A role's own colours in order; none for a role left at Discord's default. */
export function roleColours({ colors }: Pick<Role, "colors">): string[] {
	if (colors.primaryColor === 0) return [];
	return [colors.primaryColor, colors.secondaryColor, colors.tertiaryColor]
		.filter((colour) => colour !== null)
		.map(hex);
}

/** The highest chosen role that has a colour, as Discord picks the colour of a name. */
export function cardRoleOf(
	roles: Iterable<Pick<Role, "id" | "name" | "position" | "colors">>,
	chosen: readonly string[],
): CardRole | null {
	const [top] = [...roles]
		.filter((role) => chosen.includes(role.id) && role.colors.primaryColor !== 0)
		.sort((a, b) => b.position - a.position);
	return top === undefined ? null : { name: top.name, colours: roleColours(top) };
}

export async function memberCardRole(guildId: string, member: GuildMember | null): Promise<CardRole | null> {
	if (member === null) return null;
	const { cardRoleIds } = normaliseSettings(await getLevelSettings(guildId));
	return cardRoleOf(member.roles.cache.values(), cardRoleIds);
}

/** Each of these people's card role, for those already in the member cache who hold one. */
export async function cardRolesIn(guild: Guild, userIds: readonly string[]): Promise<ReadonlyMap<string, CardRole>> {
	const { cardRoleIds } = normaliseSettings(await getLevelSettings(guild.id));
	const found = new Map<string, CardRole>();
	if (cardRoleIds.length === 0) return found;

	for (const userId of userIds) {
		const role = cardRoleOf(guild.members.cache.get(userId)?.roles.cache.values() ?? [], cardRoleIds);
		if (role !== null) found.set(userId, role);
	}
	return found;
}
