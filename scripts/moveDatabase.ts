import { existsSync, rmSync, statfsSync } from "node:fs";
import { join } from "node:path";
import { placeOf, withoutSecrets } from "./database/address";
import { envFor, findBot, type RunningBot, startOn } from "./database/bot";
import { type CollectionResult, compare, type Comparison, snapshot, twoBots } from "./database/compare";
import {
	carryOn,
	choose,
	confirm,
	count,
	finishing,
	main,
	megabytes,
	paint,
	panel,
	say,
	seconds,
	secretAnswer,
	step,
	Stop,
	typedBack,
} from "./database/console";
import { docker, dockerProblem } from "./database/docker";
import { onlyOne } from "./database/lock";
import {
	type Client,
	collectionsOf,
	connect,
	databaseIn,
	ensureLogins,
	serverVersion,
	sizeOf,
} from "./database/server";
import {
	botAddress,
	type BotFile,
	botFileFrom,
	type DatabaseSettings,
	fromHost,
	isLocal,
	localAddress,
	readBotFile,
	readDatabaseSettings,
	saveDatabaseSettings,
	writeBotFile,
} from "./database/settings";
import { backupFolder, dump, restore, stamp } from "./database/tools";
import { putBack, type Undo } from "./database/undo";
import { HOUR_MS } from "@config/constants";
import { databaseAddress } from "@database/connection";

/** `npm run db:move`: copies the bot's database somewhere else, first as a rehearsal and then for real. */

/** A rehearsal writes here, never to the name the bot uses. */
const REHEARSAL = "mangdroid_rehearsal";

/** The switch watches the old database at least this long, since a busy bot saves what it counted every minute. */
const QUIET_MS = 65_000;

const REHEARSAL_COUNTS_FOR_MS = 7 * 24 * 60 * 60_000;

/** Longer than this offline is worth building a copy that follows the original, rather than one made while it waits. */
const LONG_STOP_MS = 5 * 60_000;

interface Place {
	/** For a person, with nothing secret in it. */
	name: string;
	/** What this machine connects with. */
	uri: string;
	/** What the bot connects with, which differs only for a bot in Docker. */
	forBot: string;
	here: boolean;
}

const argument = (name: string): string | null => {
	const at = process.argv.indexOf(name);
	return at === -1 ? null : (process.argv[at + 1] ?? null);
};

const secrets: string[] = [];

function placeAt(uri: string, settings: DatabaseSettings | null): Place {
	const reachable = fromHost(uri, settings);
	secrets.push(uri, reachable);
	const here = isLocal(uri, settings);
	return { name: here ? "this machine" : placeOf(uri), uri: reachable, forBot: uri, here };
}

/** Everything on this machine is done with the administrator's login, which may also make and drop databases. */
function localPlace(settings: DatabaseSettings, bot: RunningBot, database: string): Place {
	const uri = localAddress(settings, "root", "host", database);
	secrets.push(uri);
	return {
		name: "this machine",
		uri,
		forBot: localAddress(settings, "bot", bot.how === "docker" ? "container" : "host", database),
		here: true,
	};
}

/** The database `docker-compose.yml` brings has no address of its own out here, so it is found by its container's. */
async function bundledAddress(uri: string | null): Promise<string | null> {
	if (uri !== null && databaseAddress(uri)?.host !== "mongo:27017") return uri;
	const { stdout } = await docker([
		"ps",
		"--filter",
		"label=com.docker.compose.service=mongo",
		"--filter",
		`label=com.docker.compose.project.working_dir=${process.cwd()}`,
		"--format",
		"{{.ID}}",
	]);
	const id = stdout.trim().split("\n")[0] ?? "";
	if (id === "") return uri;
	const inspected = await docker(["inspect", "-f", "{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}", id]);
	const ip = inspected.stdout.trim().split(" ")[0] ?? "";
	if (ip === "") return uri;
	return (uri ?? "mongodb://mongo:27017/testify").replace("mongo:27017", `${ip}:27017`);
}

async function namedPlace(
	which: string,
	settings: DatabaseSettings | null,
	bot: RunningBot,
	database: string,
): Promise<Place> {
	if (which === "here") {
		if (settings === null) {
			throw new Stop("There is no database on this machine yet", ["Set one up first: npm run db:local"]);
		}
		return localPlace(settings, bot, database);
	}
	if (which === "previous") {
		const previous = settings?.PREVIOUS_MONGODB_URI;
		if (previous === undefined)
			throw new Stop("There is no earlier database to go back to", ["Nothing was moved yet."]);
		return { ...placeAt((await bundledAddress(previous)) ?? previous, settings), forBot: previous };
	}
	const typed = await secretAnswer("The address to move to. Nothing shows as you paste it");
	if (databaseAddress(typed) === null) {
		throw new Stop("That is not a MongoDB address", ["It should start with mongodb:// or mongodb+srv://."]);
	}
	return placeAt(typed, settings);
}

function room(bytes: number): void {
	const disk = statfsSync(backupFolder());
	const free = disk.bavail * disk.bsize;
	// Once for the file, once for the copy, and as much again for its indexes and the server's own journal.
	if (free < bytes * 3 + 1024 ** 3) {
		throw new Stop("There is not enough room on this disk", [
			`The database holds ${megabytes(bytes)} and only ${megabytes(free)} is free. Nothing was moved.`,
		]);
	}
}

function describe(result: CollectionResult): string {
	const parts = [
		result.missing > 0 ? `${count(result.missing)} missing` : "",
		result.different > 0 ? `${count(result.different)} not the same` : "",
		result.changed + result.extra > 0 ? `${count(result.changed + result.extra)} changed meanwhile` : "",
		result.expired > 0 ? `${count(result.expired)} expired on their own` : "",
		...result.problems,
	].filter((part) => part !== "");
	const base = `${count(result.copied)} of ${count(result.source)}`;
	return parts.length === 0 ? `${base}, all the same` : `${base}, ${parts.join(", ")}`;
}

function printCollections({ collections }: Comparison): void {
	const width = Math.max(...collections.map(({ name }) => name.length));
	for (const result of collections) {
		const wrong = result.missing + result.different > 0 || result.problems.length > 0;
		const line = `${result.name.padEnd(width)}  ${describe(result)}`;
		say(wrong ? paint.red(line) : line);
	}
}

interface Copied {
	comparison: Comparison;
	bytes: number;
	/** From the first read to the last check, which is how long the bot would be off. */
	tookMs: number;
}

/** Reads, writes and then looks at everything again; the caller has made sure that `into` is empty. */
async function copy(from: Place, to: Place, into: string, image: string | undefined, quietMs = 0): Promise<Copied> {
	const started = Date.now();
	const source = databaseIn(from.uri);
	const archive = join(backupFolder(), `move-${stamp(started)}.archive.gz`);
	const [reading, writing] = await Promise.all([connect(from.uri), connect(to.uri)]);

	try {
		const { bytes } = await sizeOf(reading, source);
		step("working", "Reading", `${megabytes(bytes)} from ${from.name}`);
		const [before] = await Promise.all([snapshot(reading, source, carryOn), dump(from.uri, archive, image)]);
		carryOn();
		const read = Date.now();
		step(
			"done",
			"Read",
			`${count([...before.values()].reduce((sum, item) => sum + item.records.size, 0))} records`,
			read - started,
		);

		const { failed } = await restore(to.uri, archive, source, into, image);
		if (failed > 0) throw new Stop("Some records could not be written", [`${count(failed)} were refused.`]);
		const written = Date.now();
		step("done", "Written", `to ${to.name}, as ${into}`, written - read);

		carryOn();
		const left = started + quietMs - Date.now();
		const [there] = await Promise.all([
			snapshot(writing, into, carryOn),
			new Promise((done) => setTimeout(done, Math.max(0, left))),
		]);
		const after = await snapshot(reading, source, carryOn);
		carryOn();
		const comparison = compare(before, there, after);
		step(comparison.matches ? "done" : "failed", "Checked", "every record, index and setting", Date.now() - written);
		return { comparison, bytes, tookMs: Date.now() - started };
	} finally {
		rmSync(archive, { force: true });
		await Promise.all([reading.close(), writing.close()]);
	}
}

async function hasTwoBots(client: Client, database: string): Promise<boolean> {
	const lately = { at: { $gt: new Date(Date.now() - HOUR_MS) } };
	return twoBots(await client.db(database).collection("statussamples").countDocuments(lately));
}

async function rehearse(from: Place, to: Place, settings: DatabaseSettings | null): Promise<void> {
	panel("A rehearsal", [
		`From  ${from.name}`,
		`To    ${to.name}`,
		"",
		"The bot keeps running and keeps using the database it has. The copy goes into a throwaway database,",
		"is compared with the original, and is deleted again.",
	]);
	const source = await connect(from.uri);
	const target = await connect(to.uri);
	let version: string;
	try {
		room((await sizeOf(source, databaseIn(from.uri))).bytes);
		const [had, gets] = await Promise.all([serverVersion(source), serverVersion(target)]);
		version = `MongoDB ${had} to ${gets}`;
		await target.db(REHEARSAL).dropDatabase();
		if (await hasTwoBots(source, databaseIn(from.uri))) {
			step("warning", "Two bots", "another copy of the bot seems to use this database. Stop it before the real move");
		}
	} finally {
		await Promise.all([source.close(), target.close()]);
	}
	step("done", "Servers", version);

	let made: Copied;
	try {
		made = await copy(from, to, REHEARSAL, settings?.MONGO_IMAGE);
	} finally {
		const cleaning = await connect(to.uri);
		await cleaning.db(REHEARSAL).dropDatabase();
		await cleaning.close();
	}

	say("");
	printCollections(made.comparison);
	const offline = Math.max(made.tookMs, QUIET_MS) + 30_000;
	if (!made.comparison.matches) {
		throw new Stop("The copy did not match", [
			"The lines in red above say where. Nothing was changed, and the bot goes on as it was.",
			"Do not switch yet. Run the rehearsal again, and if it says the same, show somebody those lines.",
		]);
	}
	if (settings !== null) saveDatabaseSettings({ REHEARSED_AT: new Date().toISOString() });
	panel(
		"The copy matched",
		[
			`${megabytes(made.bytes)} took ${seconds(made.tookMs)}. For the real move the bot is off for about ${seconds(offline)}.`,
			...(made.comparison.changed > 0
				? [
						`${count(made.comparison.changed)} records changed while it was made, because the bot was running. That is expected.`,
					]
				: []),
			...(offline > LONG_STOP_MS
				? ["", "That is a long time to be off. Ask for a copy that keeps up with the original before you switch."]
				: []),
			"",
			"Nothing was changed. When you are ready for the real one:",
			`  ${paint.bold("npm run db:move -- --switch")}`,
		],
		"success",
	);
}

async function holding(client: Client, database: string): Promise<{ names: string[]; documents: number }> {
	const names = await collectionsOf(client, database);
	const counts = await Promise.all(
		names.map((name) => client.db(database).collection(name).countDocuments({}, { limit: 1 })),
	);
	const filled = names.filter((_, index) => (counts[index] ?? 0) > 0);
	return { names: filled, documents: (await sizeOf(client, database)).documents };
}

/** Overwriting needs the name typed, and keeps a copy of what was there. */
async function clearTarget(to: Place, database: string, image: string | undefined, undo: Undo): Promise<void> {
	const client = await connect(to.uri);
	try {
		const { names, documents } = await holding(client, database);
		if (names.length > 0) {
			panel(
				"There is data there already",
				[
					`${to.name} holds about ${count(documents)} records in ${database}, and all of them would be replaced:`,
					names.join(", "),
					"",
					"A copy of it is kept in the backups folder first.",
				],
				"warning",
			);
			if (!(await typedBack("Replace it?", database))) throw new Stop("Stopped", ["Nothing was changed."]);
		}
		undo.push({
			what: names.length === 0 ? "emptied the unfinished copy" : "put back what was there before",
			run: async () => {
				const back = await connect(to.uri);
				await back.db(database).dropDatabase();
				await back.close();
				if (names.length > 0) await restore(to.uri, kept, database, database, image);
			},
		});
		const kept = join(backupFolder(), `replaced-${stamp()}.archive.gz`);
		if (names.length > 0) {
			await dump(to.uri, kept, image);
			step("done", "Kept", "a copy of what is being replaced");
		}
		await client.db(database).dropDatabase();
	} finally {
		await client.close();
	}
}

async function switchOver(
	from: Place,
	to: Place,
	bot: RunningBot,
	file: BotFile,
	settings: DatabaseSettings | null,
): Promise<void> {
	const text = readBotFile(file) ?? "";
	const database = databaseIn(from.uri);
	const into = databaseIn(to.uri);
	const rehearsed = Date.parse(settings?.REHEARSED_AT ?? "");
	const next = envFor(text, to.forBot, bot, to.here);

	panel("The real move", [
		`From  ${from.name}`,
		`To    ${to.name}`,
		`Bot   ${bot.called}`,
		"",
		"The bot stops, everything is copied and checked, and the bot starts on the new database.",
		"If anything goes wrong it is put back as it was. The old database is only read, never changed.",
	]);
	if (!(Date.now() - rehearsed < REHEARSAL_COUNTS_FOR_MS)) {
		step(
			"warning",
			"Rehearsal",
			"there has been none in the last week. npm run db:move makes one, with the bot running",
		);
	}
	const probe = await connect(from.uri);
	try {
		room((await sizeOf(probe, database)).bytes);
		if (await hasTwoBots(probe, database)) {
			throw new Stop("Two copies of the bot are using this database", [
				"It noted that it is running more often in the last hour than one copy does.",
				"Two copies on two databases would each lose what the other saves. Find the other one and stop it, wait an hour,",
				"then try again. Nothing was changed.",
			]);
		}
	} finally {
		await probe.close();
	}
	if (!process.argv.includes("--yes") && !(await confirm("Stop the bot and move it now?"))) {
		throw new Stop("Stopped", ["Nothing was changed."]);
	}

	const undo: Undo = [];
	const began = Date.now();
	try {
		await clearTarget(to, into, settings?.MONGO_IMAGE, undo);
		if (bot.running) {
			undo.push({ what: "started the bot on its old database", run: () => startOn(bot, text, from.forBot, settings) });
			await bot.stop();
			step("done", "Stopped", bot.called);
		}

		const { comparison } = await copy(from, to, into, settings?.MONGO_IMAGE, QUIET_MS);
		say("");
		printCollections(comparison);
		say("");
		if (!comparison.matches) throw new Stop("The copy did not match", ["The lines in red above say where."]);
		if (comparison.changed > 0) {
			throw new Stop("Something else is using the old database", [
				`${count(comparison.changed)} records changed after this bot was stopped, so another copy of the bot is running somewhere.`,
				"Two copies on two databases would each lose what the other saves. Find it and stop it, then try again.",
			]);
		}

		if (to.here && settings !== null && into !== settings.MONGO_DATABASE) {
			await ensureLogins(to.uri, settings, into);
			saveDatabaseSettings({ MONGO_DATABASE: into });
		}
		writeBotFile(file, next);
		undo.push({
			what: `put the old address back in ${file}`,
			run: async () => {
				if (bot.running) await bot.stop();
				writeBotFile(file, text);
			},
		});
		step("done", "Address", `changed in ${file}`);
		await startOn(bot, next, to.forBot, settings);
	} catch (error) {
		step("failed", "Stopping", "putting everything back as it was");
		const said = await putBack(undo, (text) => withoutSecrets(text, secrets));
		const why = error instanceof Stop ? [error.title, ...error.lines] : [String(error)];
		throw new Stop("The move did not happen", [
			...why.map((line) => withoutSecrets(line, secrets)),
			"",
			...(said.length === 0 ? ["Nothing had been changed."] : said),
		]);
	}

	if (settings !== null || to.here) {
		saveDatabaseSettings({ PREVIOUS_MONGODB_URI: from.forBot, MOVED_AT: new Date().toISOString() });
	}
	panel(
		"The bot has moved",
		[
			`It was off for ${seconds(Date.now() - began)}, and now uses ${to.name}.`,
			"",
			`The old database (${from.name}) is as it was. Leave it alone: it is the way back.`,
			`  ${paint.bold("npm run db:move -- --back")}`,
			"",
			...(to.here
				? [
						"Now set up the nightly backups, because nobody else makes any here:",
						`  ${paint.bold("npm run db:backup -- --install")}`,
					]
				: []),
		],
		"success",
	);
}

/** Points the bot at the database it had, exactly as that was left, and copies nothing. */
async function goBack(bot: RunningBot, file: BotFile, settings: DatabaseSettings | null): Promise<void> {
	const text = readBotFile(file) ?? "";
	const previous = await namedPlace("previous", settings, bot, "");
	const now = botAddress(text) ?? "";
	const since = settings?.MOVED_AT === undefined ? "the move" : new Date(settings.MOVED_AT).toLocaleString("en-GB");

	panel(
		"Going back",
		[
			`The bot goes back to ${previous.name}, as it was on ${since}.`,
			"",
			paint.bold("Everything members have done since then is left behind."),
			"It stays in the database it is in now, but the bot will not see it.",
			"",
			"To take it along instead, which replaces what the old database holds:",
			"  npm run db:move -- --switch --to previous",
		],
		"warning",
	);
	await (await connect(previous.uri)).close();
	if (!(await typedBack("Leave it behind and go back?", "go back")))
		throw new Stop("Stopped", ["Nothing was changed."]);

	const next = envFor(text, previous.forBot, bot, previous.here);
	if (bot.running) await bot.stop();
	writeBotFile(file, next);
	try {
		await startOn(bot, next, previous.forBot, settings);
	} catch (error) {
		if (bot.running) await bot.stop();
		writeBotFile(file, text);
		if (bot.running) await bot.start();
		throw error;
	}
	saveDatabaseSettings({ PREVIOUS_MONGODB_URI: now === "" ? null : now, MOVED_AT: new Date().toISOString() });
	panel("The bot is back", [`It uses ${previous.name} again.`], "success");
}

async function move(): Promise<void> {
	const file = botFileFrom(process.argv);
	const text = readBotFile(file);
	if (text === null) throw new Stop(`There is no ${file} here`, ["Run this in the bot's own folder."]);
	const problem = await dockerProblem();
	if (problem !== null) throw new Stop("Docker is not ready", problem);

	const settings = readDatabaseSettings();
	const bot = await findBot();
	if (process.argv.includes("--back")) return finishing(() => goBack(bot, file, settings));

	const uri = await bundledAddress(botAddress(text));
	if (uri === null) throw new Stop("The bot has no database yet", [`MONGODB_URI in ${file} is empty.`]);
	const current = placeAt(uri, settings);
	// The bot's own login may only read and write its database, and the comparison needs no more than that.
	const from: Place = { ...current, forBot: botAddress(text) ?? "mongodb://mongo:27017/testify" };
	let which = argument("--to");
	if (which === null && !current.here) which = "here";
	which ??= await choose("The bot already uses the database on this machine. Where to?", [
		{ title: "The database it had before", value: "previous" },
		{ title: "Another address", description: "pasted next, and never shown", value: "ask" },
	]);
	const to = await namedPlace(which, settings, bot, databaseIn(from.uri));
	if (placeOf(to.uri) === placeOf(from.uri)) {
		throw new Stop("That is where the bot already is", [`It uses ${from.name}.`]);
	}
	if (!existsSync(join(process.cwd(), "package.json"))) throw new Stop("Run this in the bot's own folder", []);

	if (process.argv.includes("--switch")) return finishing(() => switchOver(from, to, bot, file, settings));
	return finishing(() => rehearse(from, to, settings));
}

main(
	() => onlyOne(move),
	(text) => withoutSecrets(text, secrets),
);
