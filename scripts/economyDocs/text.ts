import { type Pet } from "@database/models/economy.schema";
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

/** The top of a page: its title, what it is, and a link to each topic on it, which is how a phone gets around. */
export function pageTop(title: string, intro: string, topics: readonly string[]): string {
	const links = topics.map(
		(name) =>
			`[${name}](#${name
				.toLowerCase()
				.replace(/[^\w -]/g, "")
				.replace(/ /g, "-")})`,
	);
	return [`# ${title}`, intro, `**On this page:** ${links.join(" · ")}`].join("\n\n");
}

export const RATES_NOTE =
	"The numbers are the bot's own. A server can change its rates, so yours may pay a little more or less.";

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
