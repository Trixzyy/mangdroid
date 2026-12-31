import {
	handleAlikePatch,
	handledAlike,
	listSwitchPatch,
	sharedRules,
	sharedRulesPatch,
	WORD_FILTER_DEFAULTS,
	type WordFilterFields,
	wordFilterOf,
	wordFilterPatch,
} from "@testify/shared";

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

describe("one set of rules for every list", () => {
	const set = (changes: Partial<WordFilterFields>): WordFilterFields => ({ ...WORD_FILTER_DEFAULTS, ...changes });

	it("shows a new server's filter as handled alike, by what slurs do", () => {
		expect(handledAlike(WORD_FILTER_DEFAULTS)).toBe(true);
		expect(sharedRules(WORD_FILTER_DEFAULTS)).toEqual({
			actions: ["delete", "warn", "alert"],
			timeoutMinutes: null,
			names: true,
		});
	});

	/** A server that chose different rules must go on being filtered by them, and be shown them. */
	it("keeps lists apart when they differ in any rule or in whom they skip, whatever a switched-off list says", () => {
		const both = { profanity: true, profanityActions: ["alert", "warn", "delete"], profanityNames: true } as const;
		const alike = { ...both, profanityActions: [...both.profanityActions] };

		expect(handledAlike(set(alike))).toBe(true);
		expect(handledAlike(set({ profanity: true }))).toBe(false);
		expect(handledAlike(set({ ...alike, slursTimeout: 60 }))).toBe(false);
		expect(handledAlike(set({ ...alike, profanityExemptChannelIds: ["1"] }))).toBe(false);
		expect(handledAlike(set({ customTimeout: 60, customExemptRoleIds: ["1"] }))).toBe(true);
	});

	it("gives a list switched on the shared rules, unless it was set up differently before", () => {
		expect(listSwitchPatch(WORD_FILTER_DEFAULTS, "profanity", true)).toEqual({
			profanity: true,
			profanityActions: ["delete", "warn", "alert"],
			profanityTimeout: null,
			profanityNames: true,
		});
		expect(listSwitchPatch(set({ profanityTimeout: 5 }), "profanity", true)).toEqual({ profanity: true });
		expect(listSwitchPatch(set({ profanityExemptRoleIds: ["1"] }), "profanity", true)).toEqual({ profanity: true });
		expect(listSwitchPatch(set({ slurs: false }), "profanity", true)).toEqual({ profanity: true });
		expect(listSwitchPatch(set({ profanity: true }), "custom", true)).toEqual({ custom: true });
		expect(listSwitchPatch(WORD_FILTER_DEFAULTS, "slurs", false)).toEqual({ slurs: false });
	});

	it("changes every list that follows the shared rules, and leaves one set up differently as it was", () => {
		const patch = sharedRulesPatch(set({ customTimeout: 60 }), { timeoutMinutes: 5 });

		expect(patch).toMatchObject({ slursTimeout: 5, profanityTimeout: 5, profanityNames: true });
		expect(patch).not.toHaveProperty("customTimeout");
	});

	it("handles lists alike by the worst one's rules, skipping only what all of them skipped", () => {
		const apart = set({
			profanity: true,
			exemptChannelIds: ["1"],
			slursExemptChannelIds: ["2"],
			profanityExemptChannelIds: ["2", "3"],
		});
		const joined = { ...apart, ...handleAlikePatch(apart) } as WordFilterFields;

		expect(handledAlike(joined)).toBe(true);
		expect(joined.exemptChannelIds).toEqual(["1", "2"]);
		expect(joined.profanityActions).toEqual(["delete", "warn", "alert"]);
		expect(joined.customActions).toEqual(WORD_FILTER_DEFAULTS.customActions);
	});

	it("refuses to join lists whose skipped roles would not fit in one", () => {
		const ids = (from: number): string[] => Array.from({ length: 25 }, (_, index) => String(from + index));
		expect(handleAlikePatch(set({ exemptRoleIds: ids(0), slursExemptRoleIds: ids(100) }))).toBeNull();
	});
});
