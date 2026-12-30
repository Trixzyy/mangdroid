import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DOC_FILES, DOC_PAGES, docPage, MOVED_TOPICS } from "@/features/docs/docs.pages";
import { headingName, sectionsOf } from "@/features/docs/markdown.utils";

const ROOT = resolve(__dirname, "..", "..", "..", "..");

describe("the docs pages", () => {
	/** A heading renamed in the README would otherwise leave a page silently empty. */
	it("finds every section a page names, in the file it names", () => {
		const missing = DOC_PAGES.flatMap((page) =>
			page.kind !== "markdown"
				? []
				: page.sources.flatMap((source) => {
						const text = readFileSync(resolve(ROOT, source.file), "utf8");
						const found = sectionsOf(text, source.sections ?? []);
						return (source.sections ?? [])
							.filter((_, index) => found[index] === null)
							.map((name) => `${page.slug}: ${source.file} › ${name}`);
					}),
		);

		expect(missing).toEqual([]);
	});

	it("sends every topic that moved to a heading that is there, and only from one that is gone", () => {
		const has = (address: string): boolean => {
			const [slug = "", heading = ""] = address.split("#");
			const page = docPage(slug);
			if (page?.kind !== "markdown") return false;
			return page.sources.some(({ file }) =>
				[...readFileSync(resolve(ROOT, file), "utf8").matchAll(/^#{2,3} (.+)$/gm)].some(
					(match) => headingName(match[1] ?? "").replaceAll(" ", "-") === heading,
				),
			);
		};

		expect(Object.values(MOVED_TOPICS).filter((address) => !has(address))).toEqual([]);
		expect(Object.keys(MOVED_TOPICS).filter(has)).toEqual([]);
	});

	it("reads only files that exist, and gives every page its own address", () => {
		for (const file of DOC_FILES) expect(readFileSync(resolve(ROOT, file), "utf8").length).toBeGreaterThan(0);
		expect(new Set(DOC_PAGES.map((page) => page.slug)).size).toBe(DOC_PAGES.length);
	});
});
