import mongoose from "mongoose";
import { onDatabase, placeOf, readAddress } from "./address";
import { Stop } from "./console";
import { type DatabaseSettings, LOGINS } from "./settings";
import { explainConnectionFailure } from "@database/connection";

/** Talking to a MongoDB from a script, by the same driver the bot uses. */

export type Client = mongoose.mongo.MongoClient;

const WAIT_MS = 15_000;

export async function connect(uri: string, waitMs = WAIT_MS): Promise<Client> {
	const client = new mongoose.mongo.MongoClient(uri, {
		serverSelectionTimeoutMS: waitMs,
		appName: "mangdroid-database",
	});
	try {
		await client.connect();
		await client.db().command({ ping: 1 });
		return client;
	} catch (error) {
		await client.close().catch(() => undefined);
		throw new Stop(`Cannot reach ${placeOf(uri)}`, explainConnectionFailure(error, uri).split("\n"));
	}
}

export async function withClient<T>(uri: string, work: (client: Client) => Promise<T>): Promise<T> {
	const client = await connect(uri);
	try {
		return await work(client);
	} finally {
		await client.close();
	}
}

/** Tries until the server answers, for one that has just been started. */
export async function waitForServer(uri: string, forMs: number): Promise<void> {
	const giveUpAt = Date.now() + forMs;
	for (;;) {
		try {
			await (await connect(uri, 2_000)).close();
			return;
		} catch (error) {
			if (Date.now() >= giveUpAt) throw error;
			await new Promise((done) => setTimeout(done, 1_000));
		}
	}
}

export async function serverVersion(client: Client): Promise<string> {
	const info = (await client.db().command({ buildInfo: 1 })) as { version?: string };
	return info.version ?? "unknown";
}

/** The collections a person would call data: views and the server's own are left out. */
export async function collectionsOf(client: Client, database: string): Promise<string[]> {
	const all = await client.db(database).listCollections().toArray();
	return all
		.filter((item) => item.type !== "view" && !item.name.startsWith("system."))
		.map((item) => item.name)
		.sort();
}

export async function sizeOf(client: Client, database: string): Promise<{ documents: number; bytes: number }> {
	const names = await collectionsOf(client, database);
	const counts = await Promise.all(names.map((name) => client.db(database).collection(name).estimatedDocumentCount()));
	const stats = (await client.db(database).command({ dbStats: 1 })) as { dataSize?: number };
	return { documents: counts.reduce((sum, value) => sum + value, 0), bytes: Number(stats.dataSize ?? 0) };
}

export function restoredName(database: string): string {
	return `${database}_restored`;
}

/**
 * The bot reads and writes its own database and nothing else, and the two for people can also look into one restored
 * beside it. None of them may make logins, or see the server's own databases.
 */
export async function ensureLogins(rootUri: string, settings: DatabaseSettings, database: string): Promise<void> {
	const both = (role: string): { role: string; db: string }[] =>
		[database, restoredName(database)].map((db) => ({ role, db }));
	const wanted = {
		bot: [{ role: "readWrite", db: database }],
		viewer: both("read"),
		editor: both("readWrite"),
	} as const;

	await withClient(onDatabase(rootUri, "admin"), async (client) => {
		const admin = client.db("admin");
		for (const login of ["bot", "viewer", "editor"] as const) {
			const { user, key } = LOGINS[login];
			const body = { pwd: settings[key], roles: wanted[login] };
			const { users } = (await admin.command({ usersInfo: user })) as unknown as { users: unknown[] };
			await admin.command(users.length === 0 ? { createUser: user, ...body } : { updateUser: user, ...body });
		}
	});
}

export function databaseIn(uri: string): string {
	return readAddress(uri)?.database ?? "test";
}
