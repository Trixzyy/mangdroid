import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { format, resolveConfig } from "prettier";
import { economyPages } from "./economyDocs";

/** Writes the economy guide from the economy's own numbers, so no page of it can go stale. */
async function main(): Promise<void> {
	for (const page of economyPages()) {
		const target = resolve(process.cwd(), page.file);
		mkdirSync(dirname(target), { recursive: true });
		const text = await format(page.markdown, { ...(await resolveConfig(target)), parser: "markdown" });
		writeFileSync(target, text, "utf8");
		console.log(`Wrote ${page.file}.`);
	}
}

main().catch((error: unknown) => {
	console.error(error);
	process.exit(1);
});
