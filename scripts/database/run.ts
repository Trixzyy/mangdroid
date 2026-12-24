import { spawn } from "node:child_process";

export interface Ran {
	code: number;
	stdout: string;
	stderr: string;
}

export interface RunOptions {
	input?: string;
	env?: NodeJS.ProcessEnv;
	cwd?: string;
	/** Out of reach of the terminal's Ctrl+C, so the caller decides what to do about one. */
	apart?: boolean;
	/** Each line of what the program says about its progress, as it says it. */
	onLine?: (line: string) => void;
}

/** Runs a program without a shell, so nothing in an argument is ever read as a command. */
export function run(command: string, args: readonly string[], options: RunOptions = {}): Promise<Ran> {
	return new Promise((resolve) => {
		const child = spawn(command, args, {
			stdio: ["pipe", "pipe", "pipe"],
			detached: options.apart === true && process.platform !== "win32",
			...(options.env === undefined ? {} : { env: options.env }),
			...(options.cwd === undefined ? {} : { cwd: options.cwd }),
		});
		let stdout = "";
		let stderr = "";
		let rest = "";

		child.stdout.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
		child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
			stderr += chunk;
			const lines = (rest + chunk).split("\n");
			rest = lines.pop() ?? "";
			for (const line of lines) options.onLine?.(line);
		});
		child.on("error", (error) => resolve({ code: 127, stdout, stderr: `${stderr}${error.message}` }));
		child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
		// A program that ends before it read everything closes the pipe, which its exit code already says.
		child.stdin.on("error", () => undefined);
		child.stdin.end(options.input ?? "");
	});
}

export async function has(command: string): Promise<boolean> {
	return (await run(command, ["--version"])).code === 0;
}
