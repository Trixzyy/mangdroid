import { readFileSync } from "node:fs";
import {
	DataSet,
	englishDataset,
	englishRecommendedTransformers,
	type MatchPayload,
	parseRawPattern,
	RegExpMatcher,
} from "obscenity";
import { z } from "zod";
import { dataPath } from "@core/paths";
import { cleanText, rejoinSpaced } from "@lib/moderation/textClean.util";
import { WORD_TIERS, type WordFilterTier } from "@testify/shared";

export interface WordMatch {
	tier: WordFilterTier;
	/** The listed word the text matched, never the text itself. */
	word: string;
}

interface Phrase {
	originalWord: string;
}

/** Roots in obscenity's English dataset that are slurs rather than swearing. */
export const DATASET_SLURS: ReadonlySet<string> = new Set([
	"abeed",
	"abo",
	"africoon",
	"arabush",
	"chingchong",
	"chink",
	"dyke",
	"fag",
	"kike",
	"nigger",
	"tranny",
]);

/** Slurs the dataset lacks, matched as whole words because each is part of an innocent word too. */
export const EXTRA_SLURS: readonly string[] = [
	"beaner",
	"beaners",
	"coon",
	"coons",
	"gook",
	"gooks",
	"paki",
	"pakis",
	"raghead",
	"ragheads",
	"spic",
	"spics",
	"towelhead",
	"towelheads",
	"wetback",
	"wetbacks",
];

/** Innocent words the dataset's own whitelist misses, found by the corpus in `tests/fixtures/wordFilter`. */
export const BUILT_IN_ALLOWED: readonly string[] = [
	"cockpit",
	"cockpits",
	"cumin",
	"dickey",
	"dickinson",
	"penistone",
	"pussycat",
	"scunthorpe",
	"shiitake",
];

const filterFileSchema = z.object({ words: z.array(z.string()) });

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s" };

function lettersOf(word: string): string {
	return [...word.toLowerCase()]
		.map((char) => LEET[char] ?? char)
		.join("")
		.replace(/[^a-z]/g, "");
}

function wholeWords(set: DataSet<Phrase>, words: Iterable<string>): DataSet<Phrase> {
	for (const word of words) {
		set.addPhrase((phrase) => phrase.setMetadata({ originalWord: word }).addPattern(parseRawPattern(`|${word}|`)));
	}
	return set;
}

let builtIn: { slurs: DataSet<Phrase>; profanity: DataSet<Phrase> } | undefined;

function builtInSets(): { slurs: DataSet<Phrase>; profanity: DataSet<Phrase> } {
	if (builtIn) return builtIn;
	const isSlur = (phrase: { metadata?: Phrase }): boolean => DATASET_SLURS.has(phrase.metadata?.originalWord ?? "");

	const slurs = wholeWords(
		new DataSet<Phrase>().addAll(englishDataset).removePhrasesIf((phrase) => !isSlur(phrase)),
		EXTRA_SLURS,
	);

	const raw: unknown = JSON.parse(readFileSync(dataPath("filter.json"), "utf8"));
	const listed = new Set(
		filterFileSchema
			.parse(raw)
			.words.map(lettersOf)
			.filter((word) => word.length > 2),
	);
	const profanity = wholeWords(new DataSet<Phrase>().addAll(englishDataset).removePhrasesIf(isSlur), listed);

	builtIn = { slurs, profanity };
	return builtIn;
}

/** What a server's custom word is stored as: cleaned like the text it is compared with, letters only. */
export function customWordKey(word: string): string {
	return [...cleanText(word)].filter((char) => /\p{L}/u.test(char)).join("");
}

/** A custom word is compared whole, with repeated letters cut to one on both sides, so `piiineapple` is `pineapple`. */
function squashed(word: string): string {
	return word.replace(/(\p{L})\1+/gu, "$1");
}

function customTokens(text: string): string[] {
	const unleet = [...text].map((char) => LEET[char] ?? char).join("");
	return unleet.split(/[^\p{L}]+/u).filter((token) => token !== "");
}

interface TierMatcher {
	matcher: RegExpMatcher;
	set: DataSet<Phrase>;
}

function matcherFor(set: DataSet<Phrase>, allowed: readonly string[]): TierMatcher {
	const built = set.build();
	return {
		set,
		matcher: new RegExpMatcher({
			...built,
			whitelistedTerms: [...(built.whitelistedTerms ?? []), ...BUILT_IN_ALLOWED, ...allowed],
			...englishRecommendedTransformers,
		}),
	};
}

export interface MatcherOptions {
	tiers: readonly WordFilterTier[];
	customWords?: readonly string[];
	allowWords?: readonly string[];
}

/** Runs of three or more of one letter, as in `fuuuuck`; the dataset copes with some, whole words with none. */
const STRETCHED = /(\p{L})\1{2,}/gu;

/** The text as cleaned, then with spaced-out letters joined, then with stretched letters cut to one and to two. */
function variantsOf(text: string): string[] {
	const cleaned = cleanText(text);
	const rejoined = rejoinSpaced(cleaned);
	const variants = new Set([cleaned, rejoined]);
	if (rejoined.search(STRETCHED) !== -1) {
		variants.add(rejoined.replace(STRETCHED, "$1"));
		variants.add(rejoined.replace(STRETCHED, "$1$1"));
	}
	return [...variants];
}

/** One server's compiled lists; build it once per change of settings, never per message. */
export class WordMatcher {
	readonly #tiers = new Map<WordFilterTier, TierMatcher>();
	readonly #custom: ReadonlyMap<string, string>;
	readonly #allowed: ReadonlySet<string>;

	constructor(options: MatcherOptions) {
		const allowed = (options.allowWords ?? []).map(customWordKey).filter((word) => word !== "");
		this.#allowed = new Set(allowed);
		const sets = builtInSets();
		const custom = (options.customWords ?? []).map(customWordKey).filter((word) => word.length > 1);

		for (const tier of options.tiers) {
			if (tier !== "custom") this.#tiers.set(tier, matcherFor(sets[tier], allowed));
		}
		this.#custom = new Map(
			options.tiers.includes("custom") ? custom.map((word) => [squashed(word), word] as const) : [],
		);
	}

	/** The first listed word the text holds, worst tier first, or null; `only` leaves the other tiers out. */
	find(text: string, only?: ReadonlySet<WordFilterTier>): WordMatch | null {
		const variants = variantsOf(text);

		for (const tier of WORD_TIERS) {
			if (only !== undefined && !only.has(tier)) continue;
			const entry = this.#tiers.get(tier);
			if (entry !== undefined) {
				for (const variant of variants) {
					const word = this.#firstWord(entry, variant);
					if (word !== null) return { tier, word };
				}
			}
			if (tier === "custom" && this.#custom.size > 0) {
				for (const variant of variants) {
					for (const token of customTokens(variant)) {
						const word = this.#custom.get(squashed(token));
						if (word !== undefined && !this.#allowed.has(word)) return { tier, word };
					}
				}
			}
		}
		return null;
	}

	#firstWord(entry: TierMatcher, text: string): string | null {
		const matches: MatchPayload[] = entry.matcher.getAllMatches(text, true);
		for (const match of matches) {
			const word = entry.set.getPayloadWithPhraseMetadata(match).phraseMetadata?.originalWord;
			if (word !== undefined && !this.#allowed.has(word)) return word;
		}
		return null;
	}
}

/** Keeps a word's first letter and its length, so staff can tell what was caught without reading it again. */
export function redact(word: string): string {
	const letters = [...word];
	if (letters.length === 0) return "";
	return `${letters[0] ?? ""}${"*".repeat(Math.max(letters.length - 1, 1))}`;
}
