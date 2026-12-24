import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { type Client, collectionsOf } from "./server";
import { HOUR_MS } from "@config/constants";
import { STATUS_LIMITS } from "@testify/shared";

/** Whether a copy of a database is the database: every record byte for byte, every index and every collection's options. */

const { BSON } = mongoose.mongo;

interface Kept {
	/** Of the record's own bytes, so a changed type or field order shows and not only a changed value. */
	hash: string;
	/** When MongoDB deletes it by itself, for a collection whose records expire. */
	expiresAt: number | null;
}

export interface CollectionSnapshot {
	records: Map<string, Kept>;
	indexes: Map<string, string>;
	options: string;
}

export type Snapshot = Map<string, CollectionSnapshot>;

/** The same whatever order the keys came in, and without what differs between servers and versions. */
function stable(value: unknown, without: readonly string[] = []): string {
	return JSON.stringify(value, (key, inner: unknown) => {
		if (without.includes(key)) return undefined;
		if (typeof inner !== "object" || inner === null || Array.isArray(inner)) return inner;
		return Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a.localeCompare(b)));
	});
}

interface Expiry {
	field: string;
	afterMs: number;
}

/** MongoDB goes by the earliest date where the field holds several. */
function expiryOf(record: Record<string, unknown>, rules: readonly Expiry[]): number | null {
	const times = rules.flatMap(({ field, afterMs }) => {
		const value = field
			.split(".")
			.reduce<unknown>((at, part) => (at as Record<string, unknown> | null)?.[part], record);
		const dates = (Array.isArray(value) ? value : [value]).filter((item) => item instanceof Date);
		return dates.map((date) => date.getTime() + afterMs);
	});
	return times.length === 0 ? null : Math.min(...times);
}

async function snapshotOf(client: Client, database: string, name: string): Promise<CollectionSnapshot> {
	const collection = client.db(database).collection(name);
	const [info] = await client.db(database).listCollections({ name }).toArray();
	const indexes = await collection.indexes();
	const rules = indexes.flatMap((index): Expiry[] => {
		const [field = ""] = Object.keys(index.key);
		return typeof index.expireAfterSeconds === "number" ? [{ field, afterMs: index.expireAfterSeconds * 1000 }] : [];
	});

	const records = new Map<string, Kept>();
	for await (const raw of collection.find({}, { raw: true, batchSize: 1_000 })) {
		const bytes = raw as unknown as Uint8Array;
		const record = BSON.deserialize(bytes) as Record<string, unknown>;
		records.set(BSON.EJSON.stringify(record._id, { relaxed: false }), {
			hash: createHash("sha1").update(bytes).digest("base64"),
			expiresAt: rules.length === 0 ? null : expiryOf(record, rules),
		});
	}

	return {
		records,
		indexes: new Map(
			indexes.map((index) => [
				index.name ?? "",
				`${JSON.stringify(index.key)} ${stable(index, ["v", "ns", "key", "background"])}`,
			]),
		),
		options: stable((info as { options?: unknown } | undefined)?.options ?? {}),
	};
}

export async function snapshot(
	client: Client,
	database: string,
	onCollection?: (name: string) => void,
): Promise<Snapshot> {
	const taken: Snapshot = new Map();
	// One at a time: a Raspberry Pi is doing this beside a bot that people are using.
	for (const name of await collectionsOf(client, database)) {
		onCollection?.(name);
		taken.set(name, await snapshotOf(client, database, name));
	}
	return taken;
}

export interface CollectionResult {
	name: string;
	source: number;
	copied: number;
	/** Written to or deleted by somebody while the copy was made, so the two are not expected to agree. */
	changed: number;
	/** Gone because MongoDB deletes them by themselves when their time is up. */
	expired: number;
	missing: number;
	extra: number;
	different: number;
	problems: string[];
}

/** Two servers' clocks, and the minute between one round of expiring and the next. */
const EXPIRY_SLACK_MS = 2 * 60_000;

function compareRecords(
	name: string,
	before: CollectionSnapshot | undefined,
	copy: CollectionSnapshot | undefined,
	after: CollectionSnapshot | undefined,
	now: number,
): CollectionResult {
	const result: CollectionResult = {
		name,
		source: (after ?? before)?.records.size ?? 0,
		copied: copy?.records.size ?? 0,
		changed: 0,
		expired: 0,
		missing: 0,
		extra: 0,
		different: 0,
		problems: [],
	};
	const ids = new Set([
		...(before?.records.keys() ?? []),
		...(copy?.records.keys() ?? []),
		...(after?.records.keys() ?? []),
	]);

	for (const id of ids) {
		const [was, is, copied] = [before?.records.get(id), after?.records.get(id), copy?.records.get(id)];
		const settled = was?.hash === is?.hash;
		if (settled && copied?.hash === is?.hash) continue;

		const expiresAt = (is ?? was ?? copied)?.expiresAt ?? null;
		if (expiresAt !== null && expiresAt <= now + EXPIRY_SLACK_MS && (is === undefined || copied === undefined)) {
			result.expired += 1;
		} else if (!settled || is === undefined) {
			// Either it changed while the copy was made, or it came and went between the two looks at the original.
			if (is === undefined && was === undefined) result.extra += 1;
			else result.changed += 1;
		} else if (copied === undefined) result.missing += 1;
		else result.different += 1;
	}
	return result;
}

export interface Comparison {
	collections: CollectionResult[];
	/** Everything that was still when it was copied is exactly there, and every index and option with it. */
	matches: boolean;
	/** Somebody wrote to the original while it was copied, which is fine only while the bot is meant to be running. */
	changed: number;
}

/**
 * `before` and `after` are the original on either side of the copy. A record the same in both must be the same in the
 * copy; one that differs was being used, so only the switch, with the bot stopped, can hold it to anything.
 */
export function compare(before: Snapshot, copy: Snapshot, after: Snapshot, now = Date.now()): Comparison {
	const names = [...new Set([...before.keys(), ...after.keys(), ...copy.keys()])].sort();
	const collections = names.map((name) => {
		const [was, is, copied] = [before.get(name), after.get(name), copy.get(name)];
		const result = compareRecords(name, was, copied, is, now);

		if (was !== undefined && is !== undefined && copied === undefined) result.problems.push("is not in the copy");
		if (was !== undefined && is !== undefined && copied !== undefined) {
			if (is.options !== copied.options) result.problems.push("has other options");
			for (const [index, built] of is.indexes) {
				if (was.indexes.get(index) !== built) continue;
				if (!copied.indexes.has(index)) result.problems.push(`lost the index ${index}`);
				else if (copied.indexes.get(index) !== built) result.problems.push(`has another index called ${index}`);
			}
		}
		return result;
	});

	return {
		collections,
		matches: collections.every(
			({ missing, different, problems }) => missing === 0 && different === 0 && problems.length === 0,
		),
		changed: collections.reduce((sum, { changed, extra }) => sum + changed + extra, 0),
	};
}

/** Whether the heartbeats of the last hour are more than one bot leaves, allowing for the extra one after a restart. */
export function twoBots(beatsInAnHour: number): boolean {
	return beatsInAnHour > (HOUR_MS / STATUS_LIMITS.sampleEveryMs) * 1.5;
}
