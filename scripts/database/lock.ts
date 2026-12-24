import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Stop } from "./console";
import { backupFolder } from "./tools";

/** A move, a restore and the nightly backup would each undo what another is in the middle of, so they take turns. */

function stillRuns(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		// It is there, and belongs to another account.
		return (error as NodeJS.ErrnoException).code === "EPERM";
	}
}

export async function onlyOne<T>(work: () => Promise<T>, folder = backupFolder()): Promise<T> {
	const lock = join(folder, ".running");
	const take = (): boolean => {
		try {
			writeFileSync(lock, String(process.pid), { flag: "wx" });
			return true;
		} catch {
			return false;
		}
	};

	if (!take()) {
		const holder = Number(readFileSync(lock, "utf8"));
		if (holder > 0 && holder !== process.pid && stillRuns(holder)) {
			throw new Stop("Another database command is running", [
				"A move, a restore or the nightly backup is not finished yet. Try again once it is.",
			]);
		}
		// Left by one that was cut off, by a power cut for instance.
		rmSync(lock, { force: true });
		if (!take()) throw new Stop("Another database command is running", ["Try again in a moment."]);
	}
	try {
		return await work();
	} finally {
		rmSync(lock, { force: true });
	}
}
