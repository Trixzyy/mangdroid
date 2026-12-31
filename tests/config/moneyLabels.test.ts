import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { HELD_ONLY_SOURCES, MONEY_SOURCES } from "@config/moneySources";

const labels = readFileSync(resolve(__dirname, "../../dashboard/src/features/money/money.labels.ts"), "utf8");

/** The dashboard cannot import the bot's list, so a source added there would show its raw name on the Money screen. */
it("has a dashboard label for every money source and for nothing else", () => {
	const [, table = ""] = labels.split("SOURCE_LABELS");
	const labelled = [...table.matchAll(/^\t"?([\w-]+)"?: "money\.sources\./gm)].map(([, source]) => source);

	expect(labelled.sort()).toEqual([...Object.keys(MONEY_SOURCES), ...Object.keys(HELD_ONLY_SOURCES)].sort());
});
