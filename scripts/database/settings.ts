import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, renameSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { parse } from "dotenv";
import { writeSecretFile } from "../setupQuestions";
import { settingIn, withSetting } from "./address";
import { repoRoot } from "@core/paths";

/** `.env.database`: what `npm run db:local` chose and the passwords it made, for the other database commands to read. */

export const DATABASE_FILE = ".env.database";

export const CONTAINER = "mangdroid-mongo";
export const NETWORK = "mangdroid-db";
export const VOLUME = "mangdroid-mongo-data";
export const DEFAULT_PORT = 27_017;

export const LOGINS = {
	root: { user: "root", key: "MONGO_ROOT_PASSWORD" },
	bot: { user: "mangdroid-bot", key: "MONGO_BOT_PASSWORD" },
	viewer: { user: "mangdroid-viewer", key: "MONGO_VIEWER_PASSWORD" },
	editor: { user: "mangdroid-editor", key: "MONGO_EDITOR_PASSWORD" },
} as const;

export type Login = keyof typeof LOGINS;

export type DatabaseSettings = Record<string, string>;

export function databaseFile(root = repoRoot()): string {
	return join(root, DATABASE_FILE);
}

export function readDatabaseSettings(root = repoRoot()): DatabaseSettings | null {
	const path = databaseFile(root);
	return existsSync(path) ? parse(readFileSync(path, "utf8")) : null;
}

/** Hexadecimal, so it needs no encoding in an address, no quoting in a file, and no escaping from Docker Compose. */
export function newPassword(): string {
	return randomBytes(24).toString("hex");
}

const HEADER = `# Made by \`npm run db:local\`. It holds the passwords of the database on this machine, so keep it private and never commit
# it. The database commands read it; the bot does not.
`;

/** Changes the settings given and keeps every other, so running a command again never makes a new password. */
export function saveDatabaseSettings(changes: Record<string, string | null>, root = repoRoot()): DatabaseSettings {
	const path = databaseFile(root);
	let text = existsSync(path) ? readFileSync(path, "utf8") : HEADER;
	for (const [key, value] of Object.entries(changes)) {
		// Single quotes, so dotenv and Docker Compose both take an old address with a # or a $ in it as it is.
		text = withSetting(text, key, value === null ? null : /[#$\s"]/.test(value) ? `'${value}'` : value);
	}
	replaceSecretFile(path, text);
	return parse(text);
}

/** Written beside the file and moved over it, so a power cut leaves the old one or the new one and never half of one. */
export function replaceSecretFile(path: string, text: string): void {
	const draft = join(path, "..", `.${basename(path)}.new`);
	writeSecretFile(draft, text);
	renameSync(draft, path);
}

/** The address one login uses for the database on this machine, from the machine itself or from the bot's container. */
export function localAddress(
	settings: DatabaseSettings,
	login: Login,
	from: "host" | "container" = "host",
	database = settings.MONGO_DATABASE ?? "testify",
): string {
	const { user, key } = LOGINS[login];
	const password = settings[key];
	if (password === undefined) throw new Error(`${DATABASE_FILE} has no ${key}. Run npm run db:local again.`);
	const host = from === "container" ? `${CONTAINER}:27017` : `127.0.0.1:${settings.MONGO_PORT ?? String(DEFAULT_PORT)}`;
	return `mongodb://${user}:${password}@${host}/${encodeURIComponent(database)}?authSource=admin`;
}

export type BotFile = ".env" | ".env.development";

export function botFileFrom(argv: readonly string[]): BotFile {
	return argv.includes("--dev") ? ".env.development" : ".env";
}

export function readBotFile(name: BotFile, root = repoRoot()): string | null {
	const path = join(root, name);
	return existsSync(path) ? readFileSync(path, "utf8") : null;
}

export function writeBotFile(name: BotFile, text: string, root = repoRoot()): void {
	const path = join(root, name);
	if (statSync(path).isFile()) replaceSecretFile(path, text);
}

/** The bot's own name for the database on this machine is its container's, which means nothing outside Docker. */
export function fromHost(uri: string, settings: DatabaseSettings | null): string {
	return uri.replace(`${CONTAINER}:27017`, `127.0.0.1:${settings?.MONGO_PORT ?? String(DEFAULT_PORT)}`);
}

/** Whether an address is the database `npm run db:local` set up. */
export function isLocal(uri: string, settings: DatabaseSettings | null): boolean {
	if (settings === null) return false;
	return fromHost(uri, settings).includes(`@127.0.0.1:${settings.MONGO_PORT ?? String(DEFAULT_PORT)}/`);
}

export function botAddress(text: string): string | null {
	return settingIn(text, "MONGODB_URI");
}
