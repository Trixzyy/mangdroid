import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { economyDoc } from "../../scripts/economyDoc";

// Prettier cannot load inside Jest, so wrapping and table padding are set aside before comparing.
const words = (markdown: string): string =>
	markdown
		.replace(/-{3,}(:?)/g, "---$1")
		.replace(/\s+/g, " ")
		.trim();

/** The economy page is generated from the constants, so a number changed without `npm run docs:economy` fails here. */
it("docs/economy.md matches what the economy's numbers generate", () => {
	const page = readFileSync(resolve(__dirname, "..", "..", "docs", "economy.md"), "utf8");
	expect(words(page)).toBe(words(economyDoc()));
});
