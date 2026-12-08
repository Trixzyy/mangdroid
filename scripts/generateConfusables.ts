// Writes assets/data/confusables.json: every character Unicode's TR39 says looks like a single Latin letter.
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const VERSION = "16.0.0";
const SOURCE = `https://raw.githubusercontent.com/unicode-org/unicodetools/main/unicodetools/data/security/${VERSION}/confusables.txt`;

/** One `source ; target ; type` line, kept when the target is one ASCII letter and the source is not ASCII. */
export function letterLookalikes(text: string): Record<string, string> {
	const map: Record<string, string> = {};
	for (const line of text.split("\n")) {
		const [source, target] = line.split("#")[0]?.split(";") ?? [];
		if (source === undefined || target === undefined) continue;
		const from = source.trim().split(/\s+/);
		const to = target.trim().split(/\s+/);
		if (from.length !== 1 || to.length !== 1 || from[0] === "" || to[0] === "") continue;
		const fromChar = String.fromCodePoint(Number.parseInt(from[0] ?? "", 16));
		const toChar = String.fromCodePoint(Number.parseInt(to[0] ?? "", 16));
		if ((fromChar.codePointAt(0) ?? 0) < 0x80 || !/^[A-Za-z]$/.test(toChar)) continue;
		map[fromChar] = toChar.toLowerCase();
	}
	// A small capital like Cyrillic т is listed only in its capital form, so its lower case borrows the mapping.
	for (const [fromChar, toChar] of Object.entries(map)) {
		const lower = fromChar.toLowerCase();
		if (lower !== fromChar && lower.length === 1 && (lower.codePointAt(0) ?? 0) >= 0x80) map[lower] ??= toChar;
	}
	return map;
}

async function main(): Promise<void> {
	const response = await fetch(SOURCE);
	if (!response.ok) throw new Error(`Unicode answered ${String(response.status)} for ${SOURCE}`);
	const map = letterLookalikes(await response.text());
	const file = {
		source: SOURCE,
		licence: "Unicode License v3, https://www.unicode.org/license.txt",
		map,
	};
	writeFileSync(join(__dirname, "..", "assets", "data", "confusables.json"), `${JSON.stringify(file, null, "\t")}\n`);
	console.log(`Wrote ${String(Object.keys(map).length)} look-alikes from Unicode ${VERSION}.`);
}

if (require.main === module) void main();
