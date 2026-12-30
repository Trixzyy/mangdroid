import { type Pet } from "@database/models/economy.schema";
import { CATCHES } from "@lib/economy/gathering.util";
import { petEffects } from "@lib/economy/petEffects.util";
import { formatDurationLong, formatNumber } from "@lib/format/format.util";

/** How the economy guide writes a number, a table and a topic, so every page reads the same way. */

export const n = (value: number): string => formatNumber(Math.round(value));
export const pct = (share: number): string => `${String(Math.round(share * 1000) / 10)}%`;
/** A share as percentage points, which is how odds are added together. */
export function points(share: number): string {
	const amount = Math.round(share * 1000) / 10;
	return `${String(amount)} ${amount === 1 ? "point" : "points"}`;
}
export const wait = (ms: number): string => formatDurationLong(ms);
/** A wait after the word "every": "every hour" rather than "every 1 hour". */
export const each = (ms: number): string => `every ${wait(ms).replace(/^1 (\w+)$/, "$1")}`;

const WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** A small count as a word, which reads better in a sentence. */
export const word = (count: number): string => WORDS[count] ?? n(count);
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function table(
	head: readonly string[],
	rows: readonly (readonly string[])[],
	right: readonly number[] = [],
): string {
	const align = head.map((_, index) => (right.includes(index) ? "---:" : "---"));
	return [`| ${head.join(" | ")} |`, `| ${align.join(" | ")} |`, ...rows.map((row) => `| ${row.join(" | ")} |`)].join(
		"\n",
	);
}

export const list = (...lines: string[]): string => lines.map((line) => `- ${line}`).join("\n");

export type Answer = readonly [question: string, answer: string];

export function answers(entries: readonly Answer[]): string {
	return entries.map(([question, answer]) => `**${question}** ${answer}`).join("\n\n");
}

interface Topic {
	title: string;
	/** The plain explanation, a paragraph or a list to an entry. */
	plain: readonly string[];
	questions?: readonly Answer[];
	/** Exact odds, formulas and a worked example. */
	nerdy: readonly string[];
}

/** One topic: plain words, then what people ask, then the numbers, always in that order. */
export function topic({ title, plain, questions = [], nerdy }: Topic): string {
	return [
		`## ${title}`,
		...plain,
		...(questions.length > 0 ? [`### ${title}: what people ask`, answers(questions)] : []),
		`### ${title}: nerdy details`,
		...nerdy,
	].join("\n\n");
}

export interface EconomyPage {
	/** Its address on the website, under `/docs/`. */
	slug: string;
	/** Its path in the repository. */
	file: string;
	markdown: string;
}

const RATES_NOTE =
	"The numbers are the bot's own. A server can change its rates, so yours may pay a little more or less. Back to [the economy guide](../economy.md).";

/** Every page in reading order, with the topics on it: what the first page lists and each page links at its top. */
export const PAGES = [
	{
		slug: "economy",
		file: "docs/economy.md",
		title: "The economy guide",
		intro:
			"How to earn mesos, keep them and spend them. Every number in this guide is read from the bot itself, so it is what the bot does today.",
		topics: ["Start here", "Every topic", "Questions and answers", "Nerdy details"],
	},
	{
		slug: "economy-earning",
		file: "docs/economy/earning.md",
		title: "Daily and jobs",
		intro: `The everyday ways to get mesos. ${RATES_NOTE}`,
		topics: ["Daily and begging", "Jobs", "Repairing tools"],
	},
	{
		slug: "economy-spending",
		file: "docs/economy/spending.md",
		title: "Bank, property and shop",
		intro: `How to keep your mesos safe, and what to spend them on. ${RATES_NOTE}`,
		topics: ["Bank and robbing", "Property", "The shop", "Titles and colours"],
	},
	{
		slug: "economy-gathering",
		file: "docs/economy/gathering.md",
		title: "Fishing, hunting and scouting",
		intro: `What to do between shifts, and how luck helps. There are ${n(CATCHES.length)} catches to find. ${RATES_NOTE}`,
		topics: ["Fishing", "Hunting", "Scouting", "Luck"],
	},
	{
		slug: "economy-pets",
		file: "docs/economy/pets.md",
		title: "Pets",
		intro: `What each pet does for you, and how to keep it happy. ${RATES_NOTE}`,
		topics: ["What a pet does", "Looking after your pet", "Pet trips"],
	},
	{
		slug: "economy-together",
		file: "docs/economy/together.md",
		title: "Playing together",
		intro: `Everything that takes more than one of you. ${RATES_NOTE}`,
		topics: ["Heists", "Bounties", "The weekly goal", "Town contracts", "The lottery"],
	},
	{
		slug: "economy-goals",
		file: "docs/economy/goals.md",
		title: "Quests and prestige",
		intro: `What to work towards, from your first day to starting over. It is all in \`/quests\`. ${RATES_NOTE}`,
		topics: ["First steps", "Daily quests", "Achievements", "Prestige"],
	},
	{
		slug: "economy-owners",
		file: "docs/economy/owners.md",
		title: "For server owners",
		intro: "What you can change about the economy in your server. Back to [the economy guide](../economy.md).",
		topics: ["Rates", "Switches and limits", "Everything else you can run"],
	},
] as const;

/** The address a heading gets on GitHub and on the website. */
export const anchor = (heading: string): string =>
	heading
		.toLowerCase()
		.replace(/[^\w -]/g, "")
		.replace(/ /g, "-");

/** A page: its title, what it is, a link to each topic on it, which is how a phone gets around, and then the topics. */
export function economyPage(slug: (typeof PAGES)[number]["slug"], topics: readonly string[]): EconomyPage {
	const { file, title, intro, topics: names } = PAGES.find((page) => page.slug === slug)!;
	const links = names.map((name) => `[${name}](#${anchor(name)})`);
	return {
		slug,
		file,
		markdown: [`# ${title}`, intro, `**On this page:** ${links.join(" · ")}`, ...topics].join("\n\n"),
	};
}

/** What a pet does at a given care, for a worked example. */
export function petAt(petId: string, care: number): NonNullable<ReturnType<typeof petEffects>> {
	const pet: Pick<Pet, "petId" | "happiness" | "hunger" | "lastFed" | "lastWalked"> = {
		petId,
		happiness: care,
		hunger: care,
		lastFed: null,
		lastWalked: null,
	};
	const effects = petEffects(pet, 0);
	if (effects === null) throw new Error(`The economy guide names a pet the bot does not have: ${petId}`);
	return effects;
}
