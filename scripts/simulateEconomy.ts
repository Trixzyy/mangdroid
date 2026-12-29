import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { format, resolveConfig } from "prettier";
import { report, SEEDS } from "./economySimulation/report";

/** Runs the economy on made-up servers and prints the tables; `--write` also saves them. It never opens a database. */
async function main(): Promise<void> {
	const { values } = parseArgs({
		options: {
			seeds: { type: "string", default: String(SEEDS) },
			days: { type: "string", default: "180" },
			write: { type: "string" },
		},
	});
	const text = report({ seeds: Number(values.seeds), days: Number(values.days) });
	console.log(text);
	if (values.write === undefined) return;
	const options = { ...(await resolveConfig(values.write)), parser: "markdown" };
	writeFileSync(values.write, await format(text, options), "utf8");
}

main().catch((error: unknown) => {
	console.error(error);
	process.exit(1);
});
