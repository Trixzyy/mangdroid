import { OPENING } from "@config/constants";
import { type EconomyAccount } from "@database/models/economy.schema";
import { findCosmetic, MOMENT_TITLES } from "@lib/economy/cosmetics.util";

const OPENING_TITLES: readonly string[] = [OPENING.returningTitle, OPENING.firstWeekTitle, ...MOMENT_TITLES];

const inWords = new Intl.ListFormat("en-GB", { type: "conjunction" });

function titlesText(ids: readonly string[]): string {
	const names = ids.map((id) => `**${findCosmetic(id, "title")?.name ?? id}**`);
	return names.length > 1 ? `the titles ${inWords.format(names)} are yours` : `the title ${names.join("")} is yours`;
}

/** The opening week's titles, and those kept from before it, that somebody has and may not have noticed: until they wear any title, or for a week. */
export function newOpeningTitles(
	account: Pick<EconomyAccount, "cosmetics" | "title" | "createdAt">,
	now: number = Date.now(),
): string[] {
	if (typeof account.title === "string" || now >= account.createdAt.getTime() + OPENING.lastsMs) return [];
	return OPENING_TITLES.filter((id) => account.cosmetics?.includes(id) === true);
}

export function openingTitlesLine(ids: readonly string[]): string {
	const said = titlesText(ids);
	return `${said.charAt(0).toUpperCase()}${said.slice(1)}.`;
}

/** What somebody with no account here yet reads under a screen of zeros; the first thing that pays opens one. */
export function startHint(dailyOnPanel = false, openingTitles: readonly string[] = []): string {
	const daily = dailyOnPanel ? "Claim your daily below" : "Claim your `/daily`";
	if (openingTitles.length > 0) {
		const welcome = openingTitles.includes(OPENING.returningTitle) ? "Welcome back. " : "";
		return `${welcome}Everybody has started again. ${daily} or try \`/work\`, and ${titlesText(openingTitles)}. \`/quests first-steps\` shows what comes next.`;
	}
	return `New here? ${daily} or try \`/work\` to earn your first mesos. \`/quests first-steps\` shows what comes next.`;
}
