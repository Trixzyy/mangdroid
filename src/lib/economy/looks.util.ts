import { findDressed } from "@database/repositories/economyRepository";
import { type WornLook, wornLook } from "@lib/economy/cosmetics.util";

/** The title and colour each of these members wears in this server; somebody wearing neither is not in it. */
export async function looksOf(guildId: string, userIds: readonly string[]): Promise<ReadonlyMap<string, WornLook>> {
	const dressed = userIds.length === 0 ? [] : await findDressed(guildId, userIds);
	return new Map(dressed.map((account) => [account.userId, wornLook(account)]));
}

/** A worn look as a drawn card takes it. */
export function drawnLook(look: WornLook | undefined): { title?: string; colour?: string } {
	return {
		...(look?.title === undefined ? {} : { title: look.title }),
		...(look?.colour === undefined ? {} : { colour: look.colour }),
	};
}
