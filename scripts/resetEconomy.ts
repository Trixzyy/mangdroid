import { closeSync, createReadStream, existsSync, fsyncSync, openSync, writeSync } from "node:fs";
import { basename, join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as pause } from "node:timers/promises";
import mongoose from "mongoose";
import { placeOf, withoutSecrets } from "./database/address";
import { findBot } from "./database/bot";
import { count, finishing, main, panel, say, step, Stop, typedBack } from "./database/console";
import { onlyOne } from "./database/lock";
import { botAddress, botFileFrom, fromHost, readBotFile, readDatabaseSettings } from "./database/settings";
import { backupFolder, stamp } from "./database/tools";
import { MINUTE_MS } from "@config/constants";
import { type EconomyAccount } from "@database/models/economy.schema";
import { type Wealth } from "@database/models/economyDay.schema";
import { type KeptTitle } from "@database/models/economyOpening.schema";
import { lockEconomy, unlockEconomy } from "@database/repositories/economyLockRepository";
import { keepTitles, recordOpening } from "@database/repositories/economyOpeningRepository";
import { grantCosmetic } from "@database/repositories/economyRepository";
import {
	bookClosing,
	deleteEconomy,
	fingerprintElsewhere,
	lastHeartbeat,
	leftAfterReset,
	lockReason,
	LOTTERY_COLLECTION,
	membersIn,
	OPENING_COLLECTION,
	planReset,
	readSavedLine,
	recordsOf,
	type ResetPlan,
	restoreEconomy,
	savedLines,
	type SavedRecord,
	setLockReason,
	unbookedIn,
	writeWaiting,
} from "@database/repositories/economyResetRepository";
import { type GoalCount } from "@database/repositories/serverGoalRepository";
import { GOAL_TITLE, STASH_TITLE } from "@lib/economy/cosmetics.util";
import { titlesToKeep } from "@lib/economy/keptTitles.util";
import { STATUS_LIMITS } from "@testify/shared";

/**
 * `npm run economy:reset -- --server ID` says what a new start would delete in one server. `--run` does it, and
 * `--undo FILE` puts back what it saved. `--titles FILE` only gives back the titles it holds. See `docs/conventions/decisions/economy-reset.md`.
 */

const RESETTING = "Economy reset, saved in ";
const UNDOING = "Economy reset being undone from ";

/** The bot leaves a heartbeat this often, so a silence longer than this means that none is running anywhere. */
const SILENCE_MS = STATUS_LIMITS.sampleEveryMs + MINUTE_MS;

interface Header {
	server: string;
	records: number;
	unbooked: Wealth | null;
}

export interface Request {
	server: string;
	action: "dry run" | "run" | "undo" | "titles";
	file: string | null;
}

export function readRequest(argv: readonly string[]): Request {
	const after = (name: string): string | null => {
		const at = argv.indexOf(name);
		const value = at === -1 ? undefined : argv[at + 1];
		return value === undefined || value.startsWith("--") ? null : value;
	};
	const server = after("--server");
	if (server === null || !/^\d{17,20}$/.test(server)) {
		throw new Stop("Which server?", [
			"Give its ID in full: npm run economy:reset -- --server 123456789012345678",
			"In Discord, turn on Developer Mode, right-click the server and choose Copy Server ID.",
		]);
	}
	const chosen = (["run", "undo", "titles"] as const).filter((action) => argv.includes(`--${action}`));
	if (chosen.length > 1) throw new Stop("Choose one", ["Only one of --run, --undo and --titles."]);
	const [action = "dry run"] = chosen;
	const file = action === "undo" || action === "titles" ? after(`--${action}`) : null;
	if (action === "undo" && file === null) {
		throw new Stop("Undo which reset?", ["Give the file it saved: --undo economy-….jsonl"]);
	}
	if (action === "titles" && file === null) {
		throw new Stop("Titles from which reset?", ["Give the file it saved: --titles economy-….jsonl"]);
	}
	return { server, action, file };
}

const NAMES: Record<string, string> = {
	economies: "Accounts",
	economyclosures: "Accounts closed earlier",
	heists: "Heists",
	bounties: "Bounties and raids",
	mangostashes: "Mango's Stash",
	servergoals: "Weekly goals",
	towncontracts: "Town contracts",
	[LOTTERY_COLLECTION]: "Lottery (kept, emptied)",
};

export function planLines({ counts, wealth, lottery }: ResetPlan): string[] {
	const rows = counts
		.filter(({ name }) => name !== OPENING_COLLECTION)
		.filter(({ name, here, elsewhere }) => name in NAMES || here + elsewhere > 0)
		.map(
			({ name, here, elsewhere }) =>
				`${(NAMES[name] ?? `Old casino: ${name}`).padEnd(30)}${count(here).padStart(8)}${count(elsewhere).padStart(16)}`,
		);
	return [
		`${"".padEnd(30)}${"here".padStart(8)}${"other servers".padStart(16)}`,
		...rows,
		"",
		`Wallets and banks: ${count(wealth.liquid)} mesos`,
		`Held in games: ${count(wealth.held)} mesos`,
		`Houses and businesses: ${count(wealth.property)} mesos`,
		...(lottery === null
			? []
			: [
					`The lottery loses ${count(lottery.entries)} entries, and its pool goes from ${count(lottery.pool)} to ${count(lottery.base)}.`,
				]),
		"",
		"Everybody with an account here gets the title Old Money, and whoever plays in the first week gets Day One.",
		"Team Player and Stash Finder come back with the account of whoever has earned them.",
		"Kept: economy settings, roles for sale and roles people bought, levels, warnings and everything else.",
		"The other servers' records are not touched.",
	];
}

/** Written to the disk before anything is deleted, and read back whole. */
async function save(server: string, name: string): Promise<Header> {
	const path = join(backupFolder(), name);
	const lines: string[] = [];
	for await (const line of savedLines(server)) lines.push(line);
	const header: Header = { server, records: lines.length, unbooked: await unbookedIn(server) };
	const file = openSync(path, "wx", 0o600);
	try {
		writeSync(file, [JSON.stringify(header), ...lines, ""].join("\n"));
		fsyncSync(file);
	} finally {
		closeSync(file);
	}
	return (await readSaved(server, name)).header;
}

async function readSaved(server: string, name: string): Promise<{ header: Header; records: SavedRecord[] }> {
	const path = join(backupFolder(), basename(name));
	if (!existsSync(path)) throw new Stop("The saved file is missing", [`It should be backups/${basename(name)}.`]);
	const records: SavedRecord[] = [];
	let header: Header | null = null;
	for await (const line of createInterface({ input: createReadStream(path, "utf8") })) {
		if (line === "") continue;
		if (header !== null) records.push(readSavedLine(line, server));
		else {
			header = JSON.parse(line) as Header;
			if (header.server !== server) {
				throw new Stop("That file is another server's", ["Nothing was changed."]);
			}
		}
	}
	if (header?.records !== records.length) {
		throw new Stop("The saved file is not whole", ["Nothing was changed with it."]);
	}
	return { header, records };
}

/** Refuses while any bot could still write, on this machine or on another that uses the same database. */
async function needStoppedBot(): Promise<void> {
	const bot = await findBot();
	if (bot.running) {
		throw new Stop("The bot is still running", [`Stop ${bot.called} first, then run this again. Nothing was changed.`]);
	}
	const beat = await lastHeartbeat();
	const wait = beat === null ? 0 : beat.getTime() + SILENCE_MS - Date.now();
	if (wait <= 0) return;
	step("warning", "Waiting", "to be sure no other copy of the bot is running", wait);
	await pause(wait);
	const next = await lastHeartbeat();
	if (next?.getTime() !== beat?.getTime()) {
		throw new Stop("Another copy of the bot is running", [
			"It uses this database from somewhere else. Stop it, then run this again. Nothing was changed.",
		]);
	}
}

async function reset(server: string): Promise<void> {
	const reason = await lockReason(server);
	if (reason?.startsWith(UNDOING) === true) {
		throw new Stop("An undo was cut short", [`Finish it first: --undo ${reason.slice(UNDOING.length)}`]);
	}
	if (reason !== null && !reason.startsWith(RESETTING)) {
		throw new Stop("This server's economy is shut for something else", [reason]);
	}
	const others = await fingerprintElsewhere(server);

	let name = reason?.slice(RESETTING.length) ?? "";
	let header: Header;
	if (name === "") {
		name = `economy-${server}-${stamp()}.jsonl`;
		// The reason names the file only once it is whole, so a stop before that starts again with everything still there.
		await lockEconomy(server, RESETTING);
		await writeWaiting(server);
		header = await save(server, name);
		await setLockReason(server, `${RESETTING}${name}`);
		step("done", "Saved", `${count(header.records)} records in backups/${name}`);
	} else {
		({ header } = await readSaved(server, name));
		step("done", "Carrying on", `from the reset saved in backups/${name}`);
	}

	await deleteEconomy(server);
	step("done", "Deleted", "this server's economy");
	await bookClosing(server, header.unbooked);

	const left = await leftAfterReset(server);
	if (left.length > 0) throw new Stop("Something is still there", [...left, "Run this again. The economy stays shut."]);
	if ((await fingerprintElsewhere(server)) !== others) {
		throw new Stop("Another server's records changed meanwhile", [
			"This only ever deletes the one server, so a bot is probably running. The economy stays shut.",
			"Stop every bot, then run this again.",
		]);
	}
	step("done", "Checked", "nothing is left here, and every other server is exactly as it was");
	// Last, so the first week starts when the economy can be used again, and from the file, so a second run knows them too.
	const { records } = await readSaved(server, name);
	await recordOpening(server, membersIn(records), new Date(), titlesIn(records));
	await unlockEconomy(server);
	panel(
		"Everybody starts fresh",
		[
			"Start the bot again.",
			"",
			"To take it back, stop the bot and run:",
			`  ${command(server, `--undo ${name}`)}`,
			"That also undoes what members did since. The file holds members' data, so delete it once you are happy.",
		],
		"success",
	);
}

const titlesIn = (records: readonly SavedRecord[]): KeptTitle[] =>
	titlesToKeep(recordsOf<EconomyAccount>(records, "accounts"), recordsOf<GoalCount>(records, "goals"));

/** Gives back what a reset from before it kept titles took. It only ever adds, so the bot may be running. */
async function titles(server: string, given: string): Promise<void> {
	const kept = titlesIn((await readSaved(server, given)).records);
	const holding = (title: string): string => count(kept.filter((entry) => entry.title === title).length);
	if (!(await keepTitles(server, kept))) throw new Stop("This server was never reset", ["Nothing was changed."]);
	// After the record, so an account opened in between has them one way or the other.
	let now = 0;
	for (const { userId, title } of kept) if (await grantCosmetic(server, userId, title)) now += 1;
	panel(
		"The titles are back",
		[
			`Team Player: ${holding(GOAL_TITLE)}. Stash Finder: ${holding(STASH_TITLE)}.`,
			`${count(now)} given to accounts that are open again. The rest wait for their owners to play again.`,
		],
		"success",
	);
}

async function undo(server: string, given: string): Promise<void> {
	const name = basename(given);
	const { header, records } = await readSaved(server, name);
	const others = await fingerprintElsewhere(server);
	await lockEconomy(server, `${UNDOING}${name}`);
	await setLockReason(server, `${UNDOING}${name}`);
	await writeWaiting(server);
	const now = `economy-${server}-${stamp()}-before-undo.jsonl`;
	await save(server, now);
	step("done", "Saved", `what is there now in backups/${now}`);
	await restoreEconomy(server, records);
	await bookClosing(server, header.unbooked);
	if ((await fingerprintElsewhere(server)) !== others) {
		throw new Stop("Another server's records changed meanwhile", [
			"A bot is probably running. Stop every bot, then run this again. The economy stays shut.",
		]);
	}
	await unlockEconomy(server);
	panel(
		"The old economy is back",
		[
			`${count(records.length)} records were put back. Start the bot again.`,
			"Anybody who used Delete my data since the reset has to do it once more.",
		],
		"success",
	);
}

/** The command to type next, for the same database. */
const command = (server: string, rest: string): string =>
	`npm run economy:reset -- --server ${server}${process.argv.includes("--dev") ? " --dev" : ""} ${rest}`;

const secrets: string[] = [];

async function body(): Promise<void> {
	const { server, action, file } = readRequest(process.argv.slice(2));
	const settings = readDatabaseSettings();
	const env = readBotFile(botFileFrom(process.argv));
	const address = env === null ? null : botAddress(env);
	if (address === null) throw new Stop("No database address", [`${botFileFrom(process.argv)} has no MONGODB_URI.`]);
	const uri = fromHost(address, settings);
	secrets.push(uri);

	// A dry run must not even make an index.
	await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
	try {
		if (action === "titles") {
			await titles(server, file ?? "");
			return;
		}
		const plan = await planReset(server);
		const mine = plan.counts.reduce((sum, { here }) => sum + here, 0);
		const shut = await lockReason(server);
		if (mine === 0 && shut === null && action !== "undo") {
			throw new Stop("There is no economy to reset", [
				`${placeOf(uri)} has nothing for server ${server}. Check the ID.`,
			]);
		}
		panel(`${action === "dry run" ? "What a reset would delete" : "The economy now"} in server ${server}`, [
			`In ${placeOf(uri)}`,
			"",
			...planLines(plan),
		]);

		if (action === "dry run") {
			const bot = await findBot();
			say(
				"",
				"Nothing was changed.",
				...(bot.running ? ["The bot is running, so these numbers can still move. Stop it before the real run."] : []),
				`To do it: ${command(server, "--run")}`,
				"",
			);
			return;
		}

		await needStoppedBot();
		const question =
			action === "run"
				? "This deletes every member's economy in this server."
				: "This replaces this server's economy with the saved one.";
		if (!(await typedBack(question, server))) throw new Stop("Stopped", ["Nothing was changed."]);
		await onlyOne(() => finishing(() => (action === "run" ? reset(server) : undo(server, file ?? ""))));
	} finally {
		await mongoose.disconnect();
	}
}

if (require.main === module) main(body, (text) => withoutSecrets(text, secrets));

export { reset, titles, undo };
