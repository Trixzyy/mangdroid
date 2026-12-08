import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { format, resolveConfig } from "prettier";
import { economyDoc } from "./economyDoc";

/** Writes docs/economy.md from the economy's own numbers, so the page cannot go stale. */

export async function formattedEconomyDoc(target: string): Promise<string> {
	return format(economyDoc(), { ...(await resolveConfig(target)), parser: "markdown" });
}

async function main(): Promise<void> {
	const target = resolve(process.cwd(), "docs", "economy.md");
	writeFileSync(target, await formattedEconomyDoc(target), "utf8");
	console.log("Wrote docs/economy.md.");
}

if (require.main === module) {
	main().catch((error: unknown) => {
		console.error(error);
		process.exit(1);
	});
}
