import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { manifestOf, removeBackup, sha256, toDelete } from "./backups";
import { Stop } from "./console";
import { has, run } from "./run";

/**
 * The copy that survives this machine: a folder on another disk, or anywhere rclone reaches, written `rclone:name:path`.
 * Only ever adds a backup and thins out by age, so a machine that lost its own backups can never empty this place.
 */

const RCLONE = "rclone:";

export function rcloneTarget(place: string): string | null {
	if (!place.startsWith(RCLONE)) return null;
	const target = place.slice(RCLONE.length).replace(/\/+$/, "");
	return /^[^:/-][^:/]*:/.test(target) ? target : null;
}

export async function problemWith(place: string, backups: string): Promise<string | null> {
	if (place.startsWith(RCLONE)) {
		if (rcloneTarget(place) === null) return "write it as rclone:name:folder, with the name rclone config gave it";
		return (await has("rclone")) ? null : "rclone is not installed, or not for this account";
	}
	if (!isAbsolute(place)) return "give the whole path of the folder, from the first slash";
	if (!existsSync(place)) return "that folder is not there. If it is on a drive, the drive is not connected";
	if (statSync(place).dev === statSync(backups).dev) return "that folder is on the same disk as the backups";
	return null;
}

async function rclone(...args: string[]): Promise<string> {
	const ran = await run("rclone", args);
	if (ran.code !== 0) throw new Stop("The copy elsewhere failed", ran.stderr.trim().split("\n").slice(-3));
	return ran.stdout;
}

async function toFolder(folder: string, backups: string, name: string, sum: string): Promise<void> {
	mkdirSync(folder, { recursive: true });
	const draft = join(folder, `${name}.part`);
	copyFileSync(join(backups, name), draft);
	if ((await sha256(draft)) !== sum)
		throw new Stop("The copy elsewhere failed", ["What arrived is not what was sent."]);
	renameSync(draft, join(folder, name));
	copyFileSync(join(backups, manifestOf(name)), join(folder, manifestOf(name)));
	for (const old of toDelete(readdirSync(folder))) removeBackup(folder, old);
}

async function toRclone(target: string, backups: string, name: string): Promise<void> {
	const wanted = ["--include", `/${name}`, "--include", `/${manifestOf(name)}`];
	await rclone("copy", backups, target, ...wanted);
	// Reads it back where the other end can say no checksum, as an encrypted one cannot.
	await rclone("check", backups, target, "--one-way", "--download", ...wanted);
	const there = (await rclone("lsf", "--files-only", target)).split("\n").filter((file) => file !== "");
	for (const old of toDelete(there)) {
		for (const file of [old, manifestOf(old)]) {
			if (there.includes(file)) await rclone("deletefile", `${target}/${file}`);
		}
	}
}

export async function copyAway(place: string, backups: string, name: string, sum: string): Promise<void> {
	const problem = await problemWith(place, backups);
	if (problem !== null) throw new Stop("The copy elsewhere failed", [problem]);
	const target = rcloneTarget(place);
	if (target === null) await toFolder(place, backups, name, sum);
	else await toRclone(target, backups, name);
}
