import { findDressed } from "@database/repositories/economyRepository";
import { type WornLook, wornLook } from "@lib/economy/cosmetics.util";
import { type CardRole } from "@lib/levelling/cardRole.util";

/** The title and colour each of these members wears in this server; somebody wearing neither is not in it. */
export async function looksOf(guildId: string, userIds: readonly string[]): Promise<ReadonlyMap<string, WornLook>> {
	const dressed = userIds.length === 0 ? [] : await findDressed(guildId, userIds);
	return new Map(dressed.map((account) => [account.userId, wornLook(account)]));
}

/** A worn look as a drawn card takes it; a colour somebody put on wins over the colours of a role staff chose. */
export function drawnLook(
	look: WornLook | undefined,
	role?: CardRole | null,
): { title?: string; colour?: string; gradient?: readonly string[] } {
	return {
		...(look?.title === undefined ? {} : { title: look.title }),
		...(look?.colour === undefined ? (role ? { gradient: role.colours } : {}) : { colour: look.colour }),
	};
}
