import {
	existsSync,
	readdirSync,
	renameSync,
	rmSync,
	statfsSync,
	statSync,
	truncateSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { placeOf, withoutSecrets } from "./database/address";
import {
	backupsIn,
	countProblems,
	KEEP,
	type Manifest,
	manifestOf,
	removeBackup,
	sha256,
	toDelete,
} from "./database/backups";
import { count, main, megabytes, paint, panel, say, seconds, step, Stop } from "./database/console";
import { copyAway, problemWith } from "./database/copyAway";
import { dockerProblem } from "./database/docker";
import { onlyOne } from "./database/lock";
import { installNightly, removeNightly } from "./database/nightly";
import { collectionsOf, databaseIn, serverVersion, sizeOf, withClient } from "./database/server";
import {
	botAddress,
	botFileFrom,
	type DatabaseSettings,
	fromHost,
	isLocal,
	localAddress,
	readBotFile,
	readDatabaseSettings,
	saveDatabaseSettings,
} from "./database/settings";
import { tellOwners } from "./database/tellOwners";
import { backupFolder, dump, restore, stamp } from "./database/tools";
import { MINUTE_MS } from "@config/constants";

/** `npm run db:backup`: a copy that has been tried, thinned out by age, and put somewhere other than this machine. */

/** Each backup is put in here and counted, then deleted. */
const TRIED_IN = "mangdroid_backup_check";

const LOG_BYTES = 1024 * 1024;

const secrets: string[] = [];
const clean = (text: string): string => withoutSecrets(text, secrets);

const argument = (name: string): string | null => {
	const at = process.argv.indexOf(name);
	return at === -1 ? null : (process.argv[at + 1] ?? null);
};

interface Made {
	name: string;
	manifest: Manifest;
	copiedAway: boolean;
}

/** An archive nobody has restored is only a hope, so every one is put into an empty database and counted. */
async function tryIt(
	root: string,
	archive: string,
	from: string,
	read: Record<string, number>,
	image?: string,
): Promise<void> {
	await withClient(root, async (client) => {
		const db = client.db(TRIED_IN);
		await db.dropDatabase();
		try {
			await restore(root, archive, from, TRIED_IN, image);
			const there: Record<string, number> = {};
			// What expires by itself goes on expiring here, so the tool's own count is what decides about those.
			for (const name of await collectionsOf(client, TRIED_IN)) {
				const expires = (await db.collection(name).indexes()).some((index) => index.expireAfterSeconds !== undefined);
				there[name] = expires ? (read[name] ?? 0) : await db.collection(name).countDocuments();
			}
			const problems = countProblems(read, there);
			if (problems.length > 0) throw new Stop("The backup does not restore", problems);
		} finally {
			await db.dropDatabase();
		}
	});
}

async function make(uri: string, settings: DatabaseSettings | null): Promise<Made> {
	const folder = backupFolder();
	const database = databaseIn(uri);
	const image = settings?.MONGO_IMAGE;
	const { bytes, version } = await withClient(uri, async (client) => ({
		...(await sizeOf(client, database)),
		version: await serverVersion(client),
	}));
	const disk = statfsSync(folder);
	if (disk.bavail * disk.bsize < bytes * 2 + 1024 ** 3) {
		throw new Stop("There is not enough room for a backup", [`Only ${megabytes(disk.bavail * disk.bsize)} is free.`]);
	}

	const at = Date.now();
	const name = `mangdroid-${stamp(at)}.archive.gz`;
	const draft = join(folder, `.${name}.part`);
	try {
		const collections = await dump(uri, draft, image);
		if (Object.keys(collections).length === 0)
			throw new Stop("The database is empty", ["There was nothing to back up."]);
		step(
			"done",
			"Copied",
			`${count(Object.values(collections).reduce((sum, many) => sum + many, 0))} records from ${placeOf(uri)}`,
			Date.now() - at,
		);

		const here = settings !== null && existsSync(folder);
		if (here) {
			const root = localAddress(settings, "root", "host", "admin");
			secrets.push(root);
			const started = Date.now();
			await tryIt(root, draft, database, collections, image);
			step("done", "Tried", "restored into an empty database and counted", Date.now() - started);
		} else {
			step("skipped", "Tried", "there is no database on this machine to restore it into");
		}

		const manifest: Manifest = {
			madeAt: new Date(at).toISOString(),
			database,
			server: version,
			bytes: statSync(draft).size,
			sha256: await sha256(draft),
			collections,
			tested: here ? true : null,
		};
		writeFileSync(join(folder, manifestOf(name)), `${JSON.stringify(manifest, null, "\t")}\n`, { mode: 0o600 });
		renameSync(draft, join(folder, name));
		step("done", "Kept", `backups/${name}, ${megabytes(manifest.bytes)}`);
		return { name, manifest, copiedAway: false };
	} finally {
		rmSync(draft, { force: true });
	}
}

function thinOut(): void {
	const folder = backupFolder();
	const old = toDelete(readdirSync(folder));
	for (const name of old) removeBackup(folder, name);
	step(
		"done",
		"Thinned",
		`${count(backupsIn(folder).length)} kept: ${String(KEEP.daily)} days, ${String(KEEP.weekly)} weeks, ${String(KEEP.monthly)} months`,
	);
}

/** The bot reads this, warns when it goes stale, and shows it in the owner console. */
async function record(uri: string, made: Made | null, problem: string | null): Promise<void> {
	const at = new Date();
	await withClient(uri, async (client) => {
		await client
			.db(databaseIn(uri))
			.collection("backuprecords")
			.updateOne(
				{ key: "latest" },
				{
					$set: {
						at,
						problem: problem?.slice(0, 300) ?? null,
						...(made === null
							? {}
							: {
									lastGoodAt: at,
									bytes: made.manifest.bytes,
									tested: made.manifest.tested === true,
									copiedAway: made.copiedAway,
								}),
					},
					...(made === null
						? { $setOnInsert: { lastGoodAt: null, bytes: null, tested: false, copiedAway: false, warnedAt: null } }
						: { $setOnInsert: { warnedAt: null } }),
				},
				{ upsert: true },
			);
	});
}

/** The old database is the way back, and a bot still writing to it is a second copy that nobody meant to leave on. */
async function stillUsed(settings: DatabaseSettings | null): Promise<boolean> {
	const [old, movedAt] = [settings?.PREVIOUS_MONGODB_URI, Date.parse(settings?.MOVED_AT ?? "")];
	if (settings === null || old === undefined || Number.isNaN(movedAt)) return false;
	const uri = fromHost(old, settings);
	secrets.push(uri);
	try {
		return await withClient(uri, async (client) => {
			const since = { at: { $gt: new Date(movedAt + 5 * MINUTE_MS) } };
			return (await client.db(databaseIn(uri)).collection("statussamples").findOne(since)) !== null;
		});
	} catch {
		step("skipped", "Old copy", "the old database did not answer, so nothing was checked there");
		return false;
	}
}

async function setCopyTo(place: string): Promise<void> {
	if (readDatabaseSettings() === null && place !== "none") {
		throw new Stop("There is no database on this machine yet", ["Set one up first: npm run db:local"]);
	}
	if (place === "none") saveDatabaseSettings({ BACKUP_COPY_TO: null });
	else {
		const problem = await problemWith(place, backupFolder());
		if (problem !== null) throw new Stop("Backups cannot go there", [`${problem}.`]);
		saveDatabaseSettings({ BACKUP_COPY_TO: place });
	}
	step("done", "Copies", place === "none" ? "stay on this machine only" : `go to ${place} from the next backup on`);
}

function trimLog(): void {
	const log = join(backupFolder(), "backup.log");
	if (existsSync(log) && statSync(log).size > LOG_BYTES) truncateSync(log, 0);
}

async function backup(): Promise<void> {
	const to = argument("--copy-to");
	if (to !== null) await setCopyTo(to);
	if (process.argv.includes("--uninstall")) return removeNightly();
	if (process.argv.includes("--install")) await installNightly();
	if (process.argv.includes("--nightly")) trimLog();

	const file = botFileFrom(process.argv);
	const text = readBotFile(file) ?? "";
	const settings = readDatabaseSettings();
	const began = Date.now();
	let uri: string | null = null;
	let made: Made | null = null;

	try {
		const bot = botAddress(text);
		if (bot === null) throw new Stop("The bot has no database yet", [`MONGODB_URI in ${file} is empty.`]);
		secrets.push(bot);
		const docker = await dockerProblem();
		if (docker !== null) throw new Stop("Docker is not ready", docker);

		uri =
			settings !== null && isLocal(bot, settings)
				? localAddress(settings, "root", "host", databaseIn(bot))
				: fromHost(bot, settings);
		secrets.push(uri);
		say(paint.dim(new Date(began).toISOString()));
		made = await make(uri, settings);
		thinOut();

		const place = settings?.BACKUP_COPY_TO;
		if (place === undefined) {
			step("warning", "Elsewhere", "nowhere yet. If this machine breaks, its backups go with it");
		} else {
			await copyAway(place, backupFolder(), made.name, made.manifest.sha256);
			made.copiedAway = true;
			step("done", "Elsewhere", place);
		}
		await record(uri, made, null);

		if (await stillUsed(settings)) {
			throw new Stop("Another copy of the bot is still running", [
				`It has used the old database, ${placeOf(settings?.PREVIOUS_MONGODB_URI ?? "")}, since the move.`,
				"What it saves is lost to members. Find it and stop it.",
			]);
		}
	} catch (error) {
		const why = clean(
			error instanceof Stop
				? [error.title, ...error.lines].map((line) => line.replace(/\.$/, "")).join(". ")
				: String(error),
		);
		if (uri !== null) {
			// A database that is down cannot be told, and the message to the owner says so by itself.
			await record(uri, made, why).catch(() => step("failed", "Noted", "the database could not be told"));
		}
		if (process.argv.includes("--nightly")) {
			const told = await tellOwners(
				text,
				made === null ? "Last night's backup failed" : "The nightly backup needs you",
				[
					why,
					"",
					made === null
						? "The backups from before are still there. On the bot's machine, `npm run db:backup` tries again and shows what is wrong."
						: "Last night's backup itself was made and is on the bot's machine.",
				],
			);
			step(
				told > 0 ? "done" : "failed",
				"Told",
				told > 0 ? "the owner, on Discord" : "nobody: Discord did not take the message",
			);
		}
		throw error;
	}

	panel(
		"Backed up",
		[
			`It took ${seconds(Date.now() - began)}. npm run db:restore shows every backup and puts one back.`,
			...(made.copiedAway
				? []
				: [
						"",
						"Give it a second home, on another disk or another computer:",
						"  npm run db:backup -- --copy-to /mnt/usb/mangdroid",
						"docs/database.md lists the choices.",
					]),
		],
		"success",
	);
}

main(() => onlyOne(backup), clean);
