import { existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { confirm, main, paint, panel, say, seconds, step, Stop } from "./database/console";
import { databaseCompose, docker, type DockerMachine, dockerMachine, dockerProblem } from "./database/docker";
import { armTooOld, candidates, cardDevice, IMAGES, kernelBreaksMongo8, memoryFor } from "./database/machine";
import { run } from "./database/run";
import { databaseIn, ensureLogins, waitForServer } from "./database/server";
import {
	botAddress,
	botFileFrom,
	CONTAINER,
	DATABASE_FILE,
	type DatabaseSettings,
	DEFAULT_PORT,
	isLocal,
	localAddress,
	LOGINS,
	newPassword,
	readBotFile,
	readDatabaseSettings,
	saveDatabaseSettings,
	VOLUME,
} from "./database/settings";

/** `npm run db:local`: a MongoDB on this machine, checked, with its own logins, reachable from nowhere else. */

/** MongoDB 8 on a kernel it does not get on with runs for about a minute first, so a check any shorter proves nothing. */
const SOAK_MS = 75_000;

const START_MS = 90_000;

function option(name: string): string | null {
	const at = process.argv.indexOf(name);
	return at === -1 ? null : (process.argv[at + 1] ?? null);
}

async function pageSize(image: string): Promise<string> {
	const { stdout } = await docker(["run", "--rm", "--entrypoint", "getconf", image, "PAGESIZE"]);
	return stdout.trim() === "" ? "unknown" : stdout.trim();
}

/** Starts a MongoDB with nothing in it, writes to it, and watches that it is still there afterwards. */
async function proves(image: string): Promise<string | null> {
	const name = `mangdroid-check-${String(process.pid)}`;
	const shell = (script: string) => docker(["exec", name, "mongosh", "--quiet", "--eval", script]);
	const started = await docker(["run", "-d", "--name", name, image, "--wiredTigerCacheSizeGB", "0.25"]);
	if (started.code !== 0) return started.stderr.trim().split("\n").at(-1) ?? "it did not start";

	const failed = async (): Promise<string> => {
		const { stdout, stderr } = await docker(["logs", "--tail", "40", name]);
		const lines = `${stdout}\n${stderr}`.split("\n");
		const said = lines.filter((line) => /"s":"F"|fatal|Illegal instruction|MongoDB 5\.0\+|kernel/i.test(line)).at(-1);
		return said === undefined ? "it stopped on its own" : said.slice(0, 300);
	};

	try {
		const giveUpAt = Date.now() + START_MS;
		while ((await shell("db.adminCommand('ping').ok")).stdout.trim() !== "1") {
			const { stdout } = await docker(["inspect", "-f", "{{.State.Running}}", name]);
			if (stdout.trim() !== "true" || Date.now() > giveUpAt) return await failed();
			await new Promise((done) => setTimeout(done, 1_000));
		}

		const write = `const c = db.getSiblingDB("check").c; c.createIndex({ n: 1 }, { unique: true });
			for (let i = 0; i < 20; i++) c.insertMany(Array.from({ length: 1000 }, (_, n) => ({ n: i * 1000 + n, text: "x".repeat(200) })));
			db.adminCommand({ fsync: 1 }); c.countDocuments({ n: { $gte: 100 } })`;
		if ((await shell(write)).stdout.trim() !== "19900") return await failed();

		await new Promise((done) => setTimeout(done, SOAK_MS));
		const still = await shell(`db.getSiblingDB("check").c.countDocuments({ n: { $lt: 5000 } })`);
		return still.stdout.trim() === "5000" ? null : await failed();
	} finally {
		await docker(["rm", "-f", "-v", name]);
	}
}

/** The image to use, the first that starts and stays up here. */
async function chooseImage(kernel: string): Promise<string> {
	if (kernelBreaksMongo8(kernel)) {
		step("warning", "Kernel", `Linux ${kernel} makes MongoDB 8 crash and can damage its data, so 7.0 is used`);
	}

	const refused: string[] = [];
	for (const image of candidates(kernel)) {
		step("working", "Trying", `${image}: downloading, starting, writing and watching it for ${seconds(SOAK_MS)}`);
		const pulled = await docker(["pull", "-q", image]);
		if (pulled.code !== 0) throw new Stop(`Could not download ${image}`, [pulled.stderr.trim()]);

		const problem = await proves(image);
		if (problem === null) {
			step("done", "MongoDB", `${image} works here (${await pageSize(image)}-byte memory pages)`);
			return image;
		}
		step("failed", "MongoDB", `${image} does not run here: ${problem}`);
		refused.push(`${image}: ${problem}`);
	}

	throw new Stop("No MongoDB runs on this machine", [
		...refused,
		"",
		`This is Linux ${kernel} with ${await pageSize(IMAGES.fallback)}-byte memory pages.`,
		"On a Raspberry Pi 5, 16384 means the 16 KB kernel. The 4 KB one runs more: add kernel=kernel8.img to",
		"/boot/firmware/config.txt, restart the Pi and run this again. Otherwise the bot is best left on Atlas.",
	]);
}

/** Where a folder really lives, or null where that cannot be told, as on macOS or in Docker's own machine. */
async function deviceOf(folder: string): Promise<string | null> {
	if (process.platform !== "linux") return null;
	const { code, stdout } = await run("findmnt", ["-n", "-o", "SOURCE", "-T", folder]);
	return code === 0 ? (stdout.trim().split("\n")[0] ?? null) : null;
}

async function warnAboutCard(folder: string): Promise<void> {
	const card = cardDevice((await deviceOf(folder)) ?? "");
	if (card === null) return;
	const kind = `/sys/block/${card}/device/type`;
	// Storage soldered to the board shares the card reader's name, and does not wear out like a card.
	if (existsSync(kind) && readFileSync(kind, "utf8").trim() !== "SD") return;

	panel(
		"This would keep the database on the SD card",
		[
			"A database writes all day, and SD cards wear out from it, usually without a warning.",
			"",
			"A USB or NVMe drive is the safer home. With one mounted at /mnt/ssd:",
			"  npm run db:local -- --data /mnt/ssd/mangdroid-db",
			"",
			"On the card, nightly backups with a copy elsewhere (npm run db:backup) are what saves you.",
		],
		"warning",
	);
	if (!(await confirm("Use the SD card anyway?"))) throw new Stop("Stopped", ["Nothing was set up."]);
}

function checkMachine(machine: DockerMachine): void {
	const cpuinfo = existsSync("/proc/cpuinfo") ? readFileSync("/proc/cpuinfo", "utf8") : "";
	step("done", "Machine", `Linux ${machine.kernel}, ${machine.architecture}`);
	if (armTooOld(machine.architecture, cpuinfo)) {
		throw new Stop("This processor is too old for MongoDB", [
			"Every MongoDB still given security fixes needs a newer one, such as a Raspberry Pi 5's.",
			"The bot is best left on Atlas from this machine.",
		]);
	}
	if (!machine.limitsMemory) {
		step("warning", "Memory", "Docker cannot limit memory here, so only MongoDB's own limit applies, which is enough");
	}
}

async function portIsFree(port: number): Promise<boolean> {
	const mine = await docker(["ps", "--filter", `name=^${CONTAINER}$`, "--format", "{{.Names}}"]);
	if (mine.stdout.trim() === CONTAINER) return true;
	const { createServer } = await import("node:net");
	return new Promise((done) => {
		const probe = createServer();
		probe.once("error", () => done(false));
		probe.listen(port, "127.0.0.1", () => probe.close(() => done(true)));
	});
}

function dataFolder(): string | null {
	const asked = option("--data");
	if (asked === null) return null;
	const folder = resolve(asked);
	mkdirSync(folder, { recursive: true, mode: 0o700 });
	return realpathSync(folder);
}

async function volumeExists(): Promise<boolean> {
	return (await docker(["volume", "inspect", VOLUME])).code === 0;
}

async function setUp(): Promise<{ settings: DatabaseSettings; fresh: boolean }> {
	const before = readDatabaseSettings();
	const machine = await dockerMachine();
	checkMachine(machine);

	if (before?.MONGO_IMAGE !== undefined) {
		step("done", "Settings", `kept from ${DATABASE_FILE}, with the same passwords`);
		if (option("--data") !== null && resolve(option("--data") ?? "") !== before.MONGO_DATA) {
			throw new Stop("The data already has a home", [
				`It is in ${before.MONGO_DATA ?? VOLUME}, and pointing elsewhere would start an empty database.`,
				"docs/database.md says how to move it to another drive.",
			]);
		}
		return { settings: before, fresh: false };
	}
	if (await volumeExists()) {
		throw new Stop("There is a database here already, and no passwords for it", [
			`Docker holds the volume ${VOLUME}, but ${DATABASE_FILE} is gone, and it has the passwords.`,
			`Put ${DATABASE_FILE} back from wherever you copied it.`,
			"",
			"Only if you are sure nothing in it matters:",
			`  docker rm -f ${CONTAINER}; docker volume rm ${VOLUME}`,
		]);
	}

	const folder = dataFolder();
	await warnAboutCard(folder ?? machine.dataRoot);

	const port = Number(option("--port") ?? DEFAULT_PORT);
	if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Stop("That is not a port", ["Use --port 27018."]);
	if (!(await portIsFree(port))) {
		throw new Stop(`Port ${String(port)} is in use`, [
			"Another MongoDB may be running here. Stop it, or choose another port:",
			`  npm run db:local -- --port ${String(port + 1)}`,
		]);
	}

	const image = await chooseImage(machine.kernel);
	const memory = memoryFor(machine.memoryBytes);
	const uri = botAddress(readBotFile(botFileFrom(process.argv)) ?? "");
	const settings = saveDatabaseSettings({
		MONGO_IMAGE: image,
		MONGO_PORT: String(port),
		// The same name as now, so nothing else has to change when the bot moves.
		MONGO_DATABASE: option("--name") ?? (uri === null ? "testify" : databaseIn(uri)),
		MONGO_CACHE_GB: String(memory.cacheGb),
		MONGO_MEMORY_MB: String(memory.limitMb),
		...(folder === null ? {} : { MONGO_DATA: folder }),
		...Object.fromEntries(Object.values(LOGINS).map(({ key }) => [key, newPassword()])),
	});
	step("done", "Settings", `written to ${DATABASE_FILE}, which only you can read`);
	return { settings, fresh: true };
}

async function local(): Promise<void> {
	panel("A database on this machine", [
		"This starts MongoDB here, in Docker, with logins of its own. Only this machine can reach it.",
		"Nothing is moved, and your bot is not touched.",
	]);

	const problem = await dockerProblem();
	if (problem !== null) throw new Stop("Docker is not ready", problem);

	const { settings } = await setUp();
	if (settings.MONGO_DATA === undefined && !(await volumeExists())) await docker(["volume", "create", VOLUME]);

	const up = await databaseCompose(["up", "-d"]);
	if (up.code !== 0) throw new Stop("Docker could not start it", [up.stderr.trim().split("\n").slice(-4).join("\n")]);

	const root = localAddress(settings, "root", "host", "admin");
	await waitForServer(root, START_MS);
	const uri = botAddress(readBotFile(botFileFrom(process.argv)) ?? "");
	const moved = uri !== null && isLocal(uri, settings);
	// The logins reach one database each, so a bot already here decides which one that is.
	const database = moved ? databaseIn(uri) : (settings.MONGO_DATABASE ?? "testify");
	if (database !== settings.MONGO_DATABASE) saveDatabaseSettings({ MONGO_DATABASE: database });
	await ensureLogins(root, settings, database);
	step("done", "Running", `${settings.MONGO_IMAGE ?? ""}, on 127.0.0.1:${settings.MONGO_PORT ?? ""} and nowhere else`);
	step("done", "Memory", `at most ${settings.MONGO_CACHE_GB ?? "?"} GB of cache`);
	step("done", "Logins", "one for the bot, one that can only read, and one that can edit");

	panel(
		"Ready",
		moved
			? ["The bot already uses this database.", "", "Backups: npm run db:backup"]
			: [
					`Copy ${DATABASE_FILE} somewhere safe: it has the only copy of the passwords.`,
					"",
					`${paint.bold("npm run db:move")}     tries the move with the bot still running, and changes nothing`,
					`${paint.bold("npm run db:compass")}  the address to open it with from your own computer`,
				],
		"success",
	);
	say(paint.dim("docs/database.md has every step."));
}

main(local);
