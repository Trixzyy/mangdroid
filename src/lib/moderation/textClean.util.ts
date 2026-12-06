import { readFileSync } from "node:fs";
import { z } from "zod";
import { dataPath } from "@core/paths";

/** Undoes the tricks that hide a word from a filter: invisible characters, accents, look-alike letters and spacing. */

const confusablesSchema = z.object({ map: z.record(z.string(), z.string().regex(/^[a-z]$/)) });

/** Zero-width and formatting characters, the soft hyphen, bidi controls and Hangul fillers; marks go with `MARKS`. */
const INVISIBLE =
	/[\u00ad\u061c\u115f\u1160\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufeff\uffa0]|\u{e0001}|[\u{e0020}-\u{e007f}]/gu;

const MARKS = /\p{M}/gu;
const REGIONAL_INDICATOR = /[\u{1f1e6}-\u{1f1ff}]/gu;
const CIRCLED = /[\u24b6-\u24e9]/g;
const PARENTHESISED = /[\u249c-\u24b5]/g;
const SQUARED = /[\u{1f130}-\u{1f149}\u{1f150}-\u{1f169}\u{1f170}-\u{1f189}]/gu;

let lookalikes: ReadonlyMap<string, string> | undefined;

function lookalikeMap(): ReadonlyMap<string, string> {
	if (lookalikes) return lookalikes;
	const raw: unknown = JSON.parse(readFileSync(dataPath("confusables.json"), "utf8"));
	lookalikes = new Map(Object.entries(confusablesSchema.parse(raw).map));
	return lookalikes;
}

function letterAt(base: number, code: number): string {
	return String.fromCharCode(97 + ((code - base) % 26));
}

function squaredLetter(char: string): string {
	const code = char.codePointAt(0) ?? 0;
	if (code >= 0x1f170) return letterAt(0x1f170, code);
	if (code >= 0x1f150) return letterAt(0x1f150, code);
	return letterAt(0x1f130, code);
}

/** Folds text to plain lower-case letters wherever a reader would still see the same word. */
export function cleanText(text: string): string {
	const map = lookalikeMap();
	const stripped = text
		.normalize("NFKD")
		.replace(MARKS, "")
		.replace(INVISIBLE, "")
		.replace(REGIONAL_INDICATOR, (char) => letterAt(0x1f1e6, char.codePointAt(0) ?? 0))
		.replace(SQUARED, squaredLetter)
		.replace(CIRCLED, (char) => letterAt(0x24b6, char.charCodeAt(0)))
		.replace(PARENTHESISED, (char) => letterAt(0x249c, char.charCodeAt(0)))
		.normalize("NFKC")
		.toLowerCase();

	let folded = "";
	for (const char of stripped) folded += map.get(char) ?? char;
	return folded;
}

/** Three or more single characters split by separators, as in `f u c k` or `f.u.c.k`; the run is one linear pass. */
const SPACED_RUN =
	/(?<![\p{L}\p{N}])(?:[\p{L}\p{N}$@!*+][\s._\-~|/\\,:;'"`^=]+){2,}[\p{L}\p{N}$@!*+](?![\p{L}\p{N}])/gu;
const SEPARATORS = /[\s._\-~|/\\,:;'"`^=]+/g;

export function rejoinSpaced(text: string): string {
	return text.replace(SPACED_RUN, (run) => run.replace(SEPARATORS, ""));
}
