import { PermissionsBitField } from "discord.js";
import { type TestifyClient } from "@core/client";
import { getAntiLink } from "@database/repositories/antiLinkRepository";
import { WordMatcher } from "@lib/moderation/wordMatcher.util";
import { levelHolds } from "@lib/staff/staffAccess.util";

/** What the message filters look for, so every filter matches profanity and links the same way. */

let everyList: WordMatcher | undefined;

/** Text the bot is asked to repeat is held to every built-in list, whatever a server's word filter says. */
export function containsProfanity(text: string): boolean {
	everyList ??= new WordMatcher({ tiers: ["slurs", "profanity"] });
	return everyList.find(text) !== null;
}

/** A letter or digit right before the domain keeps the scan to one pass, so a long message cannot stall the bot. */
const LINK = /https?:\/\/|www\.|discord\.gg\/|[a-z0-9]-*\.(?:com|net|org|io|gg|xyz|co)\b/i;

export function containsLink(text: string): boolean {
	return LINK.test(text);
}

/** A staff level counts as the permission it stands in for, or taking that one away would have staff's own links removed. */
export async function linksBarred(
	client: Pick<TestifyClient, "featuresOff">,
	guildId: string,
	permissions: Readonly<PermissionsBitField>,
	roleIds: readonly string[],
): Promise<boolean> {
	const settings = await getAntiLink(guildId);
	if (!settings) return false;

	const bypass = settings.bypassPermission;
	if (!Object.hasOwn(PermissionsBitField.Flags, bypass)) return true;
	if (permissions.has(bypass as keyof typeof PermissionsBitField.Flags)) return false;
	return client.featuresOff.has("anti-nuke") || !(await levelHolds(guildId, roleIds, bypass));
}
