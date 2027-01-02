import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { economyPages } from "../../scripts/economyDocs";
import { smoothieGain } from "../../scripts/economyDocs/gathering";
import { LUCK, PLANTATION } from "@config/constants";
import { GUIDE_TOPICS } from "@lib/economy/guide.util";

const read = (file: string): string => readFileSync(resolve(__dirname, "..", "..", file), "utf8");

// Prettier cannot load inside Jest, so its padding, wrapping and choice of emphasis mark are set aside before comparing.
const words = (markdown: string): string =>
	markdown
		.replace(/-{3,}(:?)/g, "---$1")
		.replace(/_(\w+)_/g, "*$1*")
		.replace(/\s+/g, " ")
		.trim();

const anchor = (heading: string): string =>
	heading
		.toLowerCase()
		.replace(/[^\w -]/g, "")
		.replace(/ /g, "-");

const pages = economyPages();
const anchorsOf = (markdown: string): string[] =>
	[...markdown.matchAll(/^#{2,3} (.+)$/gm)].map((match) => anchor(match[1] ?? ""));

describe("the economy guide", () => {
	/** Every page is generated, so a number changed without `npm run docs:economy` fails here. */
	it.each(pages.map((page) => [page.file, page.markdown]))("%s matches what the code generates", (file, markdown) => {
		expect(words(read(file))).toBe(words(markdown));
	});

	it("has a heading for every topic a Discord screen links to, on a page the website serves", () => {
		const site = read("dashboard/src/features/docs/docs.pages.ts");
		for (const { page: slug, heading } of Object.values(GUIDE_TOPICS)) {
			const page = pages.find((entry) => entry.slug === slug);
			expect(anchorsOf(page?.markdown ?? "")).toContain(heading);
			expect(site).toContain(`slug: "${slug}"`);
			expect(site).toContain(`sources: [{ file: "${page?.file ?? ""}" }]`);
		}
	});

	it("has a heading for every topic a help article links to", () => {
		const folder = resolve(__dirname, "..", "..", "assets", "support");
		const links = readdirSync(folder).flatMap((file) =>
			[...read(`assets/support/${file}`).matchAll(/\(\/docs\/(economy[^)#]*)#([^)]+)\)/g)].map((match) => ({
				file,
				slug: match[1] ?? "",
				id: match[2] ?? "",
			})),
		);
		const broken = links.filter(
			({ slug, id }) => !anchorsOf(pages.find((page) => page.slug === slug)?.markdown ?? "").includes(id),
		);

		expect(links.length).toBeGreaterThan(5);
		expect(broken).toEqual([]);
	});

	it("links only to headings that are there", () => {
		const byFile = new Map(pages.map((page) => [page.file, anchorsOf(page.markdown)]));
		for (const page of pages) {
			for (const [, path = "", id = ""] of page.markdown.matchAll(/\]\(([^)#]*)#([^)]+)\)/g)) {
				const file = path === "" ? page.file : [...byFile.keys()].find((name) => name.endsWith(`/${path}`));
				expect([page.file, path, id, byFile.get(file ?? "")?.includes(id)]).toEqual([page.file, path, id, true]);
			}
		}
	});

	it("says what each topic says about the smoothie, which must stay a little short of paying for itself", () => {
		expect(smoothieGain()).toBeLessThan(LUCK.smoothie.price);
	});

	it("hints at the plantation without naming it or giving its odds away", () => {
		const text = pages.map((page) => page.markdown).join("\n");
		expect(text).toContain("there is a fourth place on the list");
		expect(text).not.toMatch(/plantation|uninvited guest/i);
		expect(text).not.toContain(`${String(PLANTATION.chance * 100)}% of trips`);
	});
});
