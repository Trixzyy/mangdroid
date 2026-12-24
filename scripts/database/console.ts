import prompts from "prompts";
import { box, painter, type StepState, stepLine, type Tone } from "@core/terminal";

/** How every database command talks: the same boxes, steps and questions as setup and the bot's own start. */

export const paint = painter();

export function say(...lines: string[]): void {
	for (const line of lines) process.stdout.write(`${line === "" ? "" : `  ${line}`}\n`);
}

export function step(state: StepState, label: string, detail: string, ms?: number): void {
	process.stdout.write(`${stepLine(state, label, detail, ms, paint)}\n`);
}

export function panel(title: string, lines: string[], tone: Tone = "info"): void {
	process.stdout.write(`\n${box(title, lines, tone, paint).join("\n")}\n\n`);
}

/** Something the person has to put right, in words, with nothing for a stack to add. */
export class Stop extends Error {
	constructor(
		readonly title: string,
		readonly lines: string[],
	) {
		super([title, ...lines].join(" "));
		this.name = "Stop";
	}
}

const stopped = {
	onCancel: () => {
		throw new Stop("Stopped", ["Nothing was changed."]);
	},
};

export async function confirm(message: string, initial = false): Promise<boolean> {
	if (!process.stdin.isTTY) return initial;
	const { yes } = await prompts({ type: "confirm", name: "yes", message, initial }, stopped);
	return yes === true;
}

/** For what cannot be taken back: a yes is too easy to press, and a name has to be read to be typed. */
export async function typedBack(message: string, expected: string): Promise<boolean> {
	if (!process.stdin.isTTY) return false;
	const { typed } = await prompts({ type: "text", name: "typed", message: `${message} Type ${expected}` }, stopped);
	return typeof typed === "string" && typed.trim() === expected;
}

/** Shows nothing of what is typed, and keeps it out of the shell's history and the list of running programs. */
export async function secretAnswer(message: string): Promise<string> {
	if (!process.stdin.isTTY) return "";
	const { value } = await prompts({ type: "password", name: "value", message }, stopped);
	return String(value ?? "").trim();
}

export async function choose<T extends string>(
	message: string,
	choices: { title: string; description?: string; value: T }[],
): Promise<T> {
	const { value } = await prompts({ type: "select", name: "value", message, choices, initial: 0 }, stopped);
	return value as T;
}

export function seconds(ms: number): string {
	const total = Math.max(1, Math.round(ms / 1000));
	const minutes = Math.floor(total / 60);
	if (minutes === 0) return `${String(total)} seconds`;
	return `${String(minutes)} min ${String(total % 60)} s`;
}

export function megabytes(bytes: number): string {
	const mb = bytes / 1024 / 1024;
	return mb < 0.1 ? "under 0.1 MB" : `${mb.toLocaleString("en-GB", { maximumFractionDigits: 1 })} MB`;
}

export const count = (value: number): string => value.toLocaleString("en-GB");

let stopAsked = false;

/** Between steps of work that can be put back: ends it there when somebody pressed Ctrl+C. */
export function carryOn(): void {
	if (!stopAsked) return;
	stopAsked = false;
	throw new Stop("Stopped", ["You asked it to stop."]);
}

/** While this runs, Ctrl+C is noted rather than obeyed at once, so nothing is ever left half done. */
export async function finishing<T>(work: () => Promise<T>): Promise<T> {
	const note = (): void => {
		stopAsked = true;
		step("warning", "Stopping", "at the next safe moment, and putting things back");
	};
	const signals = ["SIGINT", "SIGTERM"] as const;
	for (const signal of signals) process.on(signal, note);
	try {
		return await work();
	} finally {
		stopAsked = false;
		for (const signal of signals) process.off(signal, note);
	}
}

/** Runs a command, turning a `Stop` into a box and anything else into a line with the error, never an address. */
export function main(body: () => Promise<void>, clean: (text: string) => string = (text) => text): void {
	// An SSH session that drops must not end a move half way, nor may printing to a terminal that is gone.
	process.on("SIGHUP", () => undefined);
	process.stdout.on("error", () => undefined);
	process.stderr.on("error", () => undefined);

	body().then(
		// The driver and the prompts can each keep the process open a while after the work is done.
		() => process.exit(process.exitCode ?? 0),
		(error: unknown) => {
			if (error instanceof Stop) panel(error.title, error.lines, "error");
			else {
				const text = error instanceof Error ? (error.stack ?? error.message) : String(error);
				process.stderr.write(`\n${clean(text)}\n`);
			}
			process.exit(1);
		},
	);
}
