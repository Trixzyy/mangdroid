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

/** The words in a text as letters alone, numbers and symbols that stand for letters read as them. */
function customTokens(text: string): string[] {
	const unleet = [...text].map((char) => LEET[char] ?? char).join("");
	return unleet.split(/[^\p{L}]+/u).filter((token) => token !== "");
}

/** What a server typed, cleaned like the text it is compared with: one entry for a word, several for a phrase. */
export function customWordParts(word: string): string[] {
	return customTokens(rejoinSpaced(cleanText(word)));
}

/** A server's word with its spaces and symbols dropped, letters only. */
export function customWordKey(word: string): string {
	return customWordParts(word).join("");
}

/** Repeated letters cut to one, which a word and every stretched spelling of it share. */
function squashed(word: string): string {
	return word.replace(/(\p{L})\1+/gu, "$1");
}

/** Whether a token is the word or a stretched spelling of it, so `piiineapple` is `pineapple` but `as` is not `ass`. */
function spells(token: string, word: string): boolean {
	if (token === word) return true;
	const runs = (text: string): string[] => text.match(/(\p{L})\1*/gu) ?? [];
	const written = runs(token);
	const listed = runs(word);
	return (
		written.length === listed.length &&
		listed.every((run, index) => {
			const other = written[index] ?? "";
			return other.startsWith(run);
		})
	);
}

interface CustomEntry {
	parts: readonly string[];
	key: string;
}

/** Each entry is found by its first word; a phrase is also listed run together, as `bad idea` and `badidea`. */
function customIndex(words: readonly string[]): Map<string, CustomEntry[]> {
	const index = new Map<string, CustomEntry[]>();
	for (const word of words) {
		const parts = customWordParts(word);
		const key = parts.join("");
		if (key.length < 2) continue;
		for (const spelling of parts.length > 1 ? [parts, [key]] : [parts]) {
			const first = squashed(spelling[0] ?? "");
			index.set(first, [...(index.get(first) ?? []), { parts: spelling, key }]);
		}
	}
	return index;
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
	readonly #custom: ReadonlyMap<string, readonly CustomEntry[]>;
	readonly #allowed: ReadonlySet<string>;

	constructor(options: MatcherOptions) {
		const allowed = (options.allowWords ?? []).map(customWordKey).filter((word) => word !== "");
		this.#allowed = new Set(allowed);
		// A phrase is let through as it is written too, since the whitelist compares spaces.
		const phrases = (options.allowWords ?? []).map((word) => cleanText(word).trim()).filter((word) => /\s/u.test(word));
		const sets = builtInSets();

		for (const tier of options.tiers) {
			if (tier !== "custom") this.#tiers.set(tier, matcherFor(sets[tier], [...allowed, ...phrases]));
		}
		this.#custom = customIndex(options.tiers.includes("custom") ? (options.customWords ?? []) : []);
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
					const word = this.#customWord(customTokens(variant));
					if (word !== null) return { tier, word };
				}
			}
		}
		return null;
	}

	#customWord(tokens: readonly string[]): string | null {
		for (const [index, token] of tokens.entries()) {
			const found = this.#custom
				.get(squashed(token))
				?.find(
					(entry) =>
						!this.#allowed.has(entry.key) &&
						entry.parts.every((part, offset) => spells(tokens[index + offset] ?? "", part)),
				);
			if (found !== undefined) return found.key;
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
