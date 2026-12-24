import { websitePage } from "@core/website";

/** Links from a Discord screen to its own topic in the economy guide, which `npm run docs:economy` writes. */

/** Each topic's page on the website and its heading there. */
export const GUIDE_TOPICS = {
	start: { page: "economy", heading: "start-here", label: "How the economy works" },
	daily: { page: "economy-earning", heading: "daily-and-begging", label: "How the daily works" },
	jobs: { page: "economy-earning", heading: "jobs", label: "How jobs work" },
	bank: { page: "economy-earning", heading: "bank-and-robbing", label: "How to keep mesos safe" },
	property: { page: "economy-earning", heading: "property", label: "How property works" },
	shop: { page: "economy-earning", heading: "the-shop", label: "What to buy first" },
	gathering: { page: "economy-gathering", heading: "fishing", label: "How gathering works" },
	luck: { page: "economy-gathering", heading: "luck", label: "How luck works" },
	pets: { page: "economy-gathering", heading: "pets", label: "How pets work" },
	heists: { page: "economy-together", heading: "heists", label: "How heists work" },
	bounties: { page: "economy-together", heading: "bounties", label: "How bounties work" },
	quests: { page: "economy-together", heading: "quests-and-the-weekly-goal", label: "How quests work" },
	prestige: { page: "economy-together", heading: "prestige", label: "How prestige works" },
	lottery: { page: "economy-together", heading: "the-lottery", label: "How the lottery works" },
	owners: { page: "economy", heading: "for-server-owners", label: "What each setting does" },
} as const;

export type GuideTopic = keyof typeof GUIDE_TOPICS;

/** A masked link to a topic; undefined when members have no website to open, so its line is left out. */
export function guideLink(topic: GuideTopic): string | undefined {
	const { page, heading, label } = GUIDE_TOPICS[topic];
	const url = websitePage(`/docs/${page}#${heading}`);
	return url === null ? undefined : `[${label}](${url})`;
}

/** The same link as a small last line, for a screen that writes its own text. */
export function smallLink(topic: GuideTopic): string {
	const link = guideLink(topic);
	return link === undefined ? "" : `\n-# ${link}`;
}
