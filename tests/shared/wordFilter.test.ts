import { WORD_FILTER_DEFAULTS, wordFilterOf, wordFilterPatch } from "@testify/shared";

describe("wordFilterOf", () => {
	it("gives a server with no record the defaults: slurs on, deleted and warned", () => {
		expect(wordFilterOf(null)).toEqual(WORD_FILTER_DEFAULTS);
		expect(WORD_FILTER_DEFAULTS.slursActions).toEqual(["delete", "warn", "alert"]);
	});

	/** Mongoose fills defaults only on write, so an old or hand-edited record is read back field by field. */
	it("reads an odd record sensibly rather than trusting it", () => {
		const read = wordFilterOf({
			slurs: "yes",
			slursActions: ["delete", "explode", 3],
			slursTimeout: 7,
			customWords: "nope",
			alertChannelId: 5,
			profanity: true,
		});

		expect(read).toMatchObject({
			slurs: true,
			slursActions: ["delete"],
			slursTimeout: null,
			customWords: [],
			alertChannelId: null,
			profanity: true,
		});
	});
});

describe("wordFilterPatch", () => {
	it("refuses an empty change, an unknown action, an odd timeout and a word with no letter", () => {
		expect(wordFilterPatch.safeParse({}).success).toBe(false);
		expect(wordFilterPatch.safeParse({ slursActions: ["ban"] }).success).toBe(false);
		expect(wordFilterPatch.safeParse({ slursTimeout: 7 }).success).toBe(false);
		expect(wordFilterPatch.safeParse({ customWords: ["123"] }).success).toBe(false);
		expect(wordFilterPatch.safeParse({ customWords: ["kiwi"], slursTimeout: 60 }).success).toBe(true);
	});
});
