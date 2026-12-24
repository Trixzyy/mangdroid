import { copyFileSync, existsSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { placeOf, withoutSecrets } from "./database/address";
import { type Backup, backupsIn, countProblems, madeAt, manifestOf, readManifest, sha256 } from "./database/backups";
import { findBot, type RunningBot, startOn } from "./database/bot";
import { carryOn, choose, count, finishing, main, megabytes, panel, step, Stop, typedBack } from "./database/console";
import { dockerProblem } from "./database/docker";
import { onlyOne } from "./database/lock";
import { type Client, collectionsOf, databaseIn, restoredName, withClient } from "./database/server";
import {
	botAddress,
	botFileFrom,
	type DatabaseSettings,
	fromHost,
	isLocal,
	localAddress,
	readBotFile,
	readDatabaseSettings,
} from "./database/settings";
import { backupFolder, dump, restore, stamp } from "./database/tools";
import { putBack, type Undo } from "./database/undo";

/** `npm run db:restore`: puts a backup beside the live database to look at, or in its place. */

const secrets: string[] = [];
const clean = (text: string): string => withoutSecrets(text, secrets);

const argument = (name: string): string | null => {
	const at = process.argv.indexOf(name);
	return at === -1 ? null : (process.argv[at + 1] ?? null);
};

interface Target {
	uri: string;
	/** What the bot connects with. */
	forBot: string;
	database: string;
	settings: DatabaseSettings | null;
}

const total = (collections: Record<string, number>): number =>
	Object.values(collections).reduce((sum, many) => sum + many, 0);

function when(backup: Backup): string {
	return new Date(backup.manifest.madeAt).toLocaleString("en-GB", { dateStyle: "full", timeStyle: "short" });
}

/** A backup from another machine is copied in beside the others, with the notes that say it is whole. */
function bringIn(path: string): Backup {
	const file = resolve(path);
	const name = basename(file);
	const manifest = existsSync(file) ? readManifest(dirname(file), name) : null;
	if (manifest === null || madeAt(name) === null) {
		throw new Stop("That is not a backup this can read", [
			`It needs the .archive.gz file as npm run db:backup named it, and ${manifestOf(name)} beside it.`,
		]);
	}
	if (dirname(file) !== backupFolder()) {
		copyFileSync(file, join(backupFolder(), name));
		copyFileSync(manifestOf(file), join(backupFolder(), manifestOf(name)));
	}
	return { name, manifest };
}

async function pick(): Promise<Backup> {
	const file = argument("--file");
	if (file !== null) return bringIn(file);

	const backups = backupsIn(backupFolder());
	if (backups.length === 0) {
		throw new Stop("There are no backups here", [
			"npm run db:backup makes one. To use one from somewhere else:",
			"  npm run db:restore -- --file /path/to/mangdroid-….archive.gz",
		]);
	}
	if (process.argv.includes("--latest")) return backups[0]!;
	const chosen = await choose(
		"Which backup?",
		backups.map((backup) => ({
			title: when(backup),
			description: `${count(total(backup.manifest.collections))} records, ${megabytes(backup.manifest.bytes)}`,
			value: backup.name,
		})),
	);
	return backups.find(({ name }) => name === chosen)!;
}

/** Records that expire by themselves may already have, so only the others are held to what the backup held. */
async function check(client: Client, database: string, wanted: Record<string, number>): Promise<void> {
	const there: Record<string, number> = {};
	for (const name of await collectionsOf(client, database)) {
		const collection = client.db(database).collection(name);
		const expires = (await collection.indexes()).some((index) => index.expireAfterSeconds !== undefined);
		there[name] = expires ? (wanted[name] ?? 0) : await collection.countDocuments();
	}
	const problems = countProblems(wanted, there);
	if (problems.length > 0) throw new Stop("The restored copy is not whole", problems);
}

async function putIn(target: Target, backup: Backup, into: string): Promise<void> {
	const started = Date.now();
	const archive = join(backupFolder(), backup.name);
	await withClient(target.uri, async (client) => {
		await client.db(into).dropDatabase();
		await restore(target.uri, archive, backup.manifest.database, into, target.settings?.MONGO_IMAGE);
		carryOn();
		await check(client, into, backup.manifest.collections);
	});
	step(
		"done",
		"Restored",
		`${count(total(backup.manifest.collections))} records into ${into}, and counted`,
		Date.now() - started,
	);
}

async function beside(target: Target, backup: Backup): Promise<void> {
	const into = restoredName(target.database);
	await putIn(target, backup, into);
	panel(
		"It is beside the live database",
		[
			`${into} holds everything as it was on ${when(backup)}. The bot does not see it, and nothing live was changed.`,
			`It is on the same server, ${placeOf(target.uri).split(" · ")[0] ?? ""}.`,
			"Open it in Compass to compare, or to copy one record back.",
			"",
			"Take it away again when you are done, since it holds members' data:",
			"  npm run db:restore -- --forget",
		],
		"success",
	);
}

async function inPlace(target: Target, backup: Backup, bot: RunningBot, envText: string): Promise<void> {
	panel(
		"This replaces the live database",
		[
			`Everything goes back to ${when(backup)}. What members have done since then is undone,`,
			"and anything somebody asked to have deleted since then comes back.",
			"",
			`The live database is ${placeOf(target.uri)}.`,
			"What is there now is kept in the backups folder first, and put back if anything goes wrong.",
			`The bot stops while it happens (${bot.called}).`,
		],
		"warning",
	);
	if (!(await typedBack("Replace the live database?", target.database))) {
		throw new Stop("Stopped", ["Nothing was changed."]);
	}

	const kept = join(backupFolder(), `before-restore-${stamp()}.archive.gz`);
	const undo: Undo = [];
	const image = target.settings?.MONGO_IMAGE;
	try {
		if (bot.running) {
			undo.push({ what: "started the bot again", run: () => startOn(bot, envText, target.forBot, target.settings) });
			await bot.stop();
			step("done", "Stopped", bot.called);
		}
		await dump(target.uri, kept, image);
		step("done", "Kept", `what is there now, as backups/${basename(kept)}`);
		carryOn();
		undo.push({
			what: "put back what was there before",
			run: async () => {
				await withClient(target.uri, (client) => client.db(target.database).dropDatabase());
				await restore(target.uri, kept, target.database, target.database, image);
			},
		});
		await putIn(target, backup, target.database);
		undo.pop();
	} catch (error) {
		step("failed", "Stopping", "putting everything back as it was");
		const said = await putBack(undo, clean);
		const why = error instanceof Stop ? [error.title, ...error.lines] : [String(error)];
		throw new Stop("The restore did not happen", [...why.map(clean), "", ...said]);
	}
	// The data is right by now, so a bot that will not start is a problem of its own and no reason to undo it.
	await startOn(bot, envText, target.forBot, target.settings);
	panel(
		"Restored",
		[
			`The bot uses the data from ${when(backup)}.`,
			`What was there before is in backups/${basename(kept)} for 30 days.`,
		],
		"success",
	);
}

async function restoreDatabase(): Promise<void> {
	const file = botFileFrom(process.argv);
	const envText = readBotFile(file) ?? "";
	const bot = botAddress(envText);
	if (bot === null) throw new Stop("The bot has no database yet", [`MONGODB_URI in ${file} is empty.`]);
	const problem = await dockerProblem();
	if (problem !== null) throw new Stop("Docker is not ready", problem);

	const settings = readDatabaseSettings();
	const database = databaseIn(bot);
	const here = settings !== null && isLocal(bot, settings);
	const uri = here ? localAddress(settings, "root", "host", database) : fromHost(bot, settings);
	secrets.push(bot, uri);
	const target: Target = { uri, forBot: bot, database, settings };

	if (process.argv.includes("--forget")) {
		await withClient(uri, (client) => client.db(restoredName(database)).dropDatabase());
		step("done", "Taken away", restoredName(database));
		return;
	}

	const backup = await pick();
	if ((await sha256(join(backupFolder(), backup.name))) !== backup.manifest.sha256) {
		throw new Stop("This backup is damaged", [
			"It is not the file that was made. Choose another, or the copy kept elsewhere.",
		]);
	}
	const how =
		argument("--as") ??
		(await choose("What do you want to do with it?", [
			{ title: "Look at it beside the live data", description: "changes nothing the bot uses", value: "beside" },
			{ title: "Replace the live data with it", description: `in ${placeOf(uri)}`, value: "live" },
		]));

	if (how === "beside") return finishing(() => beside(target, backup));
	if (how !== "live") throw new Stop("Say how", ["--as beside, or --as live"]);
	const running = await findBot();
	return finishing(() => inPlace(target, backup, running, envText));
}

main(() => onlyOne(restoreDatabase), clean);
