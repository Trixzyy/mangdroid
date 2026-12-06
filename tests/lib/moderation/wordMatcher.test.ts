import { containsProfanity } from "@lib/moderation/contentFilter.util";
import { cleanText, rejoinSpaced } from "@lib/moderation/textClean.util";
import { customWordKey, redact, WordMatcher } from "@lib/moderation/wordMatcher.util";
import {
	CLEAN,
	DODGES,
	HELD_BACK_CLEAN,
	HELD_BACK_DODGES,
	PROFANITY,
	rot13,
	SLURS,
} from "@tests/fixtures/wordFilterCorpus";

const slursOnly = new WordMatcher({ tiers: ["slurs"] });
const everyList = new WordMatcher({ tiers: ["slurs", "profanity"] });

function missedDodges(matcher: WordMatcher, words: readonly string[]): string[] {
	const missed: string[] = [];
	for (const word of words) {
		for (const [dodge, write] of Object.entries(DODGES)) {
			if (matcher.find(write(word)) === null) missed.push(`${dodge} (${redact(word)})`);
		}
	}
	return missed;
}

describe("cleanText", () => {
	it("undoes look-alikes, accents, invisible characters and decorated letters", () => {
		const cases: [string, string][] = [
			["Ｈｅｌｌｏ", "hello"],
			["h\u200be\u00adl\u2060lo", "hello"],
			["hé\u0301llö", "hello"],
			["һеllо", "hello"],
			["ѕтоск", "stock"],
			["𝐡𝐞𝐥𝐥𝐨", "hello"],
			["ⓗⓔⓛⓛⓞ", "hello"],
			["🇭🇪🇱🇱🇴", "hello"],
			["🅷🅴🅻🅻🅾", "hello"],
		];

		expect(cases.filter(([text, want]) => cleanText(text) !== want)).toEqual([]);
	});

	it("leaves another script's own letters alone where nothing Latin looks like them", () => {
		expect(cleanText("こんにちは")).toBe("こんにちは");
	});
});

describe("rejoinSpaced", () => {
	it("joins single letters split by one kind of separator, and never ordinary words", () => {
		expect(rejoinSpaced("say f u c k now")).toBe("say fuck now");
		expect(rejoinSpaced("f.u.c.k")).toBe("fuck");
		expect(rejoinSpaced("I am ok, a b")).toBe("I am ok, a b");
		expect(rejoinSpaced("of u can come")).toBe("of u can come");
	});
});

describe("WordMatcher against the corpus", () => {
	/** The slur tier is on in every server, so every dodge of every slur in the corpus has to be caught. */
	it("catches every dodge of every slur", () => {
		expect(missedDodges(slursOnly, SLURS)).toEqual([]);
	});

	it("catches every dodge of every swear word", () => {
		expect(missedDodges(everyList, PROFANITY)).toEqual([]);
	});

	/** Scunthorpe, cockpit and Dickinson are the classic ways a filter embarrasses a server. */
	it("flags none of the innocent text", () => {
		expect(CLEAN.filter((text) => everyList.find(text) !== null)).toEqual([]);
		expect(HELD_BACK_CLEAN.filter((text) => slursOnly.find(text) !== null)).toEqual([]);
	});

	/** A name and a bird are the same letters as the swear words, so only a server's own allowlist can tell them apart. */
	it("flags only the held-back text that really does use the word", () => {
		expect(HELD_BACK_CLEAN.filter((text) => everyList.find(text) !== null)).toEqual([
			"Dick Van Dyke was in Mary Poppins",
			"look at the cocks crowing at dawn",
		]);
	});

	it("catches at least three in four of the dodges written after tuning", () => {
		const caught = HELD_BACK_DODGES.filter((text) => everyList.find(text) !== null);

		expect(caught.length / HELD_BACK_DODGES.length).toBeGreaterThanOrEqual(0.75);
	});

	/** The filter reads every message in every server that turns it on, so nobody can write one that stalls it. */
	it("reads a long hostile message quickly", () => {
		const hostile = `${"a.".repeat(400)}${"\u200b".repeat(400)}${"ⓐ".repeat(400)}${"aaaa ".repeat(160)}`;
		const started = performance.now();
		everyList.find(hostile);

		expect(performance.now() - started).toBeLessThan(250);
	});
});

describe("WordMatcher with a server's own lists", () => {
	it("judges a message as its worst word, so a slur beside a swear word is handled as a slur", () => {
		expect(everyList.find(`fuck that ${SLURS[0] ?? ""}`)).toEqual({
			tier: "slurs",
			word: expect.any(String) as string,
		});
	});

	it("matches custom words in Latin letters and in other scripts, dodged the same ways", () => {
		const matcher = new WordMatcher({ tiers: ["custom"], customWords: ["Pineapple", "дурак"] });

		expect(matcher.find("i love p i n e a p p l e")).toEqual({ tier: "custom", word: "pineapple" });
		expect(matcher.find("ты ДУРАК")).toEqual({ tier: "custom", word: customWordKey("дурак") });
		expect(matcher.find("pineapples are fine, and so is дураки")).toBeNull();
	});

	it("lets a server allow an innocent word, or a listed word outright", () => {
		expect(everyList.find("look at the cocks crowing")).not.toBeNull();
		expect(new WordMatcher({ tiers: ["profanity"], allowWords: ["cocks"] }).find("the cocks crowing")).toBeNull();
		expect(new WordMatcher({ tiers: ["profanity"], allowWords: ["damn"] }).find("damn it")).toBeNull();
	});

	it("checks only the tiers it was given", () => {
		expect(slursOnly.find("fuck")).toBeNull();
		expect(new WordMatcher({ tiers: [] }).find(SLURS[0] ?? "")).toBeNull();
	});
});

describe("redact", () => {
	it("keeps the first letter and the length", () => {
		expect(redact("fuck")).toBe("f***");
		expect(redact("ab")).toBe("a*");
		expect(redact("")).toBe("");
		expect(redact(rot13("avttre"))).toMatch(/^n\*{5}$/);
	});
});

describe("containsProfanity", () => {
	it("holds what the bot is asked to repeat to both built-in lists, dodges included", () => {
		expect(containsProfanity("f u c k")).toBe(true);
		expect(containsProfanity("a nice cockpit")).toBe(false);
	});
});
