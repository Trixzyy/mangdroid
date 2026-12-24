import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const WORKFLOWS = resolve(__dirname, "..", "..", ".github", "workflows");

/** Every script a step runs, `run:` and `github-script`'s `script:`, with its line, read by indentation. */
function scriptsOf(workflow: string): { line: number; text: string }[] {
	const lines = workflow.split(/\r?\n/);
	return lines.flatMap((line, index) => {
		const step = /^(\s*)(?:- )?(?:run|script):\s*(.*)$/.exec(line);
		if (step === null) return [];
		const indent = (step[1] ?? "").length;
		const rest = lines.slice(index + 1);
		const end = rest.findIndex((next) => next.trim() !== "" && next.length - next.trimStart().length <= indent);
		return [{ line: index + 1, text: [step[2], ...(end === -1 ? rest : rest.slice(0, end))].join("\n") }];
	});
}

const workflows = readdirSync(WORKFLOWS)
	.filter((file) => /\.ya?ml$/.test(file))
	.map((file) => ({ file, text: readFileSync(join(WORKFLOWS, file), "utf8") }));

describe("the workflows", () => {
	/** An expression is pasted in before the shell reads the script, so a value reaches one through `env:` instead. */
	it("never write an expression into a script a step runs", () => {
		expect(workflows.flatMap(({ text }) => scriptsOf(text)).length).toBeGreaterThan(5);

		const injected = workflows.flatMap(({ file, text }) =>
			scriptsOf(text)
				.filter((script) => script.text.includes("${{"))
				.map((script) => `${file}:${String(script.line)}`),
		);
		expect(injected).toEqual([]);
	});

	/** Both run with the repository's secrets on behalf of a pull request anybody can open. */
	it("never trigger on an event that hands a fork's code the repository's secrets", () => {
		const risky = workflows.filter(({ text }) => /^\s*(pull_request_target|workflow_run)\s*:/m.test(text));
		expect(risky.map(({ file }) => file)).toEqual([]);
	});
});
