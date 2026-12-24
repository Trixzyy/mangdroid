import { createHash } from "node:crypto";
import { createReadStream, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DAY_MS } from "@config/constants";

/** The backups in a folder: what they are called, what is known about each, and which to keep. */

export interface Manifest {
	madeAt: string;
	database: string;
	server: string;
	bytes: number;
	sha256: string;
	/** How many records each collection had when it was read. */
	collections: Record<string, number>;
	/** Whether it was put into an empty database and counted, or null where there is no server here to try it on. */
	tested: true | null;
}

export interface Backup {
	name: string;
	manifest: Manifest;
}

const NAME = /^mangdroid-(\d{4}-\d\d-\d\d)-(\d\d)-(\d\d)-(\d\d)\.archive\.gz$/;

/** What a move or a restore put aside before it replaced something, which is only wanted for a while. */
const PUT_ASIDE = /^(?:replaced|before-restore)-(\d{4}-\d\d-\d\d)-.*\.archive\.gz(?:\.json)?$/;

const ASIDE_FOR_MS = 30 * DAY_MS;

export const manifestOf = (name: string): string => `${name}.json`;

export function madeAt(name: string): Date | null {
	const [, day, hours, minutes, seconds] = NAME.exec(name) ?? [];
	return day === undefined ? null : new Date(`${day}T${hours}:${minutes}:${seconds}Z`);
}

const RECENT_MS = 2 * DAY_MS;

export const KEEP = { daily: 7, weekly: 4, monthly: 3 } as const;

/** Monday's date, so a week that runs over New Year is still one week. */
function weekOf(date: Date): string {
	const monday = new Date(date.getTime() - ((date.getUTCDay() + 6) % 7) * DAY_MS);
	return monday.toISOString().slice(0, 10);
}

/**
 * The names to delete: all but those of the last two days, and the newest of each of the last seven days, four
 * weeks and three months that have one.
 * Counted in backups rather than from today, so a machine that was off for a month does not delete what it has left.
 */
export function toDelete(names: readonly string[], now = Date.now()): string[] {
	const dated = names
		.flatMap((name) => {
			const at = madeAt(name);
			return at === null ? [] : [{ name, at }];
		})
		.sort((a, b) => b.at.getTime() - a.at.getTime());

	// All of the last two days, so a backup made just before a hand edit is not thinned out by the one after it.
	const kept = new Set(dated.filter(({ at }) => now - at.getTime() < RECENT_MS).map(({ name }) => name));
	const spans: [number, (at: Date) => string][] = [
		[KEEP.daily, (at) => at.toISOString().slice(0, 10)],
		[KEEP.weekly, weekOf],
		[KEEP.monthly, (at) => at.toISOString().slice(0, 7)],
	];
	for (const [many, spanOf] of spans) {
		const seen = new Set<string>();
		for (const { name, at } of dated) {
			const span = spanOf(at);
			if (seen.has(span)) continue;
			if (seen.size === many) break;
			seen.add(span);
			kept.add(name);
		}
	}

	const aside = names.filter((name) => {
		const day = PUT_ASIDE.exec(name)?.[1];
		return day !== undefined && now - Date.parse(day) > ASIDE_FOR_MS;
	});
	return [...dated.map(({ name }) => name).filter((name) => !kept.has(name)), ...aside];
}

export function readManifest(folder: string, name: string): Manifest | null {
	try {
		return JSON.parse(readFileSync(join(folder, manifestOf(name)), "utf8")) as Manifest;
	} catch {
		return null;
	}
}

/** Newest first. One without its notes is left out, because nothing says it was finished. */
export function backupsIn(folder: string): Backup[] {
	return readdirSync(folder)
		.filter((name) => madeAt(name) !== null)
		.sort()
		.reverse()
		.flatMap((name) => {
			const manifest = readManifest(folder, name);
			return manifest === null ? [] : [{ name, manifest }];
		});
}

export function removeBackup(folder: string, name: string): void {
	for (const file of [name, manifestOf(name)]) rmSync(join(folder, file), { force: true });
}

export async function sha256(path: string): Promise<string> {
	const hash = createHash("sha256");
	for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
	return hash.digest("hex");
}

/** What is wrong with a restored copy, one line each, given what was read out. */
export function countProblems(read: Record<string, number>, restored: Record<string, number>): string[] {
	return Object.entries(read).flatMap(([name, wanted]) => {
		const got = restored[name];
		if (got === wanted) return [];
		return [got === undefined ? `${name} is missing` : `${name} has ${String(got)} of ${String(wanted)} records`];
	});
}
