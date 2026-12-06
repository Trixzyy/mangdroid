import { WordMatcher } from "@lib/moderation/wordMatcher.util";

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
