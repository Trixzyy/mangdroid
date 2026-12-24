import { dirname, join } from "node:path";
import { step, Stop } from "./console";
import { run } from "./run";
import { backupFolder } from "./tools";
import { repoRoot } from "@core/paths";

/** The nightly backup is a line in this account's own crontab, so it runs whether or not the bot does. */

const MARK = "# mangdroid nightly backup";

/** Quoted for a shell, with `%` escaped because cron would end the line there. */
const quoted = (text: string): string => `'${text.replaceAll("'", "'\\''")}'`.replaceAll("%", "\\%");

export function nightlyLine(root: string, node: string, path: string): string {
	const tsx = join(root, "node_modules", "tsx", "dist", "cli.mjs");
	const script = join(root, "scripts", "backupDatabase.ts");
	const log = join(root, "backups", "backup.log");
	// Cron starts with almost no PATH, and docker and rclone have to be found.
	return `30 4 * * * cd ${quoted(root)} && PATH=${quoted(path)} ${quoted(node)} ${quoted(tsx)} ${quoted(script)} --nightly >> ${quoted(log)} 2>&1 ${MARK}`;
}

/** The crontab with that one line in it, whatever it held before and however often this is run. */
export function withNightly(crontab: string, line: string | null): string {
	const others = crontab.split("\n").filter((row) => !row.endsWith(MARK) && row !== "");
	return `${[...others, ...(line === null ? [] : [line])].join("\n")}\n`;
}

async function change(line: string | null): Promise<void> {
	const now = await run("crontab", ["-l"]);
	if (now.code === 127) {
		throw new Stop("This machine has no cron", [
			"On a Raspberry Pi: sudo apt install cron",
			"Anywhere else, have the machine run this every night:",
			"  npm run db:backup -- --nightly",
		]);
	}
	// It also ends with an error where there is no crontab yet, which is an empty one; any other reason must not empty it.
	if (now.code !== 0 && !/no crontab/i.test(now.stderr)) throw new Stop("Cannot read the crontab", [now.stderr.trim()]);
	const set = await run("crontab", ["-"], { input: withNightly(now.code === 0 ? now.stdout : "", line) });
	if (set.code !== 0) throw new Stop("Cannot change the crontab", [set.stderr.trim()]);
}

export async function installNightly(): Promise<void> {
	backupFolder();
	const path = [
		...new Set([
			dirname(process.execPath),
			...(process.env.PATH ?? "").split(":"),
			"/usr/local/bin",
			"/usr/bin",
			"/bin",
		]),
	];
	const useful = path.filter((folder) => folder.startsWith("/") && !folder.includes("node_modules"));
	await change(nightlyLine(repoRoot(), process.execPath, useful.join(":")));
	step("done", "Nightly", "every night at 04:30 by this machine's clock. The first one is made now");
}

export async function removeNightly(): Promise<void> {
	await change(null);
	step("done", "Nightly", "switched off. The backups already made are kept");
}
