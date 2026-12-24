import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { writeSecretFile } from "../setupQuestions";
import { onDatabase, withoutSecrets } from "./address";
import { Stop } from "./console";
import { docker } from "./docker";
import { IMAGES } from "./machine";
import { databaseIn } from "./server";
import { repoRoot } from "@core/paths";

/** `mongodump` and `mongorestore`, from the MongoDB image this machine already has. */

export function backupFolder(): string {
	const folder = join(repoRoot(), "backups");
	mkdirSync(folder, { recursive: true, mode: 0o700 });
	return folder;
}

/** For a file name, in UTC, so that names sort by when they were made. */
export function stamp(at = Date.now()): string {
	return new Date(at).toISOString().slice(0, 19).replace(/[:T]/g, "-");
}

/** Docker on Linux can use the machine's own network; elsewhere the machine has a name of its own from inside. */
function seenFromTools(uri: string): string {
	return process.platform === "linux" ? uri : uri.replace(/@(?:127\.0\.0\.1|localhost):/, "@host.docker.internal:");
}

/**
 * The address goes in a file only this account can read, in a folder that is deleted again. As an argument, every
 * account on the machine could read it in the list of running programs.
 */
async function tool(
	name: "mongodump" | "mongorestore",
	uri: string,
	archive: string,
	args: readonly string[],
	image: string,
): Promise<string> {
	const work = mkdtempSync(join(backupFolder(), ".work-"));
	try {
		writeSecretFile(join(work, "address.yml"), `uri: ${JSON.stringify(seenFromTools(uri))}\n`);
		const linux = process.platform === "linux";
		const ran = await docker([
			"run",
			"--rm",
			...(linux
				? ["--network", "host", "--user", `${String(process.getuid?.() ?? 0)}:${String(process.getgid?.() ?? 0)}`]
				: []),
			"-v",
			`${work}:/work:ro`,
			"-v",
			`${dirname(archive)}:/backups`,
			"--entrypoint",
			name,
			image,
			"--config=/work/address.yml",
			`--archive=/backups/${basename(archive)}`,
			"--gzip",
			...args,
		]);
		if (ran.code !== 0) {
			const why = withoutSecrets(ran.stderr, [uri]).trim().split("\n").slice(-3);
			throw new Stop(name === "mongodump" ? "The copy could not be read out" : "The copy could not be written", why);
		}
		return ran.stderr;
	} finally {
		rmSync(work, { recursive: true, force: true });
	}
}

/** How many records each collection had when it was read, from what the tool says as it finishes each. */
export function dumpedCounts(output: string): Record<string, number> {
	const done = output.matchAll(/done dumping `?[^.`\s]+`?\.`?(.+?)`? \((\d+) documents?\)/g);
	return Object.fromEntries([...done].map((match) => [match[1] ?? "", Number(match[2])]));
}

export function restoredCount(output: string): { restored: number; failed: number } | null {
	const match = /(\d+) document\(s\) restored successfully\. (\d+) document\(s\) failed to restore/.exec(output);
	return match === null ? null : { restored: Number(match[1]), failed: Number(match[2]) };
}

export async function dump(
	uri: string,
	archive: string,
	image: string = IMAGES.newest,
): Promise<Record<string, number>> {
	// An empty file made here first belongs to this account and is private before anything is in it.
	writeSecretFile(archive, "");
	return dumpedCounts(await tool("mongodump", onDatabase(uri, databaseIn(uri)), archive, [], image));
}

/** Writes an archive into a database that is empty or not there. Whoever calls it has made sure of that. */
export async function restore(
	uri: string,
	archive: string,
	from: string,
	to: string,
	image: string = IMAGES.newest,
): Promise<{ restored: number; failed: number }> {
	const said = await tool(
		"mongorestore",
		onDatabase(uri, "admin"),
		archive,
		[`--nsInclude=${from}.*`, `--nsFrom=${from}.*`, `--nsTo=${to}.*`, "--stopOnError"],
		image,
	);
	const counted = restoredCount(said);
	if (counted === null)
		throw new Stop("The copy could not be written", ["mongorestore did not say how much it wrote."]);
	return counted;
}
