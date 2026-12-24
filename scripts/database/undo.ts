import { step } from "./console";

/** What to do, newest first, to be back where it started. Each step takes itself off once it no longer applies. */
export type Undo = { what: string; run: () => Promise<void> }[];

export async function putBack(undo: Undo, clean: (text: string) => string): Promise<string[]> {
	const said: string[] = [];
	for (const { what, run: back } of [...undo].reverse()) {
		try {
			await back();
			step("done", "Put back", what);
			said.push(`${what}: done`);
		} catch (error) {
			step("failed", "Put back", what);
			said.push(`${what}: FAILED, ${clean(error instanceof Error ? error.message : String(error))}`);
		}
	}
	return said;
}
