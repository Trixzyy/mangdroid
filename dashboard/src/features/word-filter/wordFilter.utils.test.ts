import { WORD_FILTER_DEFAULTS } from "@testify/shared";
import { parseWords, timeoutText, wordFilterSummary } from "@/features/word-filter/wordFilter.utils";
import { i18next } from "@/i18n";

describe("the word filter's rules", () => {
	it("splits typed words by line and comma and drops blanks", () => {
		expect(parseWords(" one,two\n\n three ,")).toEqual(["one", "two", "three"]);
	});

	it("names a timeout in its largest whole unit", () => {
		expect([5, 60, 1440, 10080].map(timeoutText)).toEqual(["5 minutes", "1 hour", "1 day", "1 week"]);
	});

	it("says which lists are on, or that nothing is checked", () => {
		const t = i18next.t.bind(i18next);
		expect(wordFilterSummary({ ...WORD_FILTER_DEFAULTS, custom: true, botMissing: [], alertCanSend: true }, t)).toBe(
			"On for: Slurs, Your own words.",
		);
		expect(wordFilterSummary({ ...WORD_FILTER_DEFAULTS, slurs: false, botMissing: [], alertCanSend: true }, t)).toBe(
			"Every list is off, so nothing is checked.",
		);
	});
});
