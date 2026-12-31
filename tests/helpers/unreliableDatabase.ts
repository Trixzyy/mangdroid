import mongoose from "mongoose";

/** Failures a real run has and a test cannot wait for: a process that stops around a write, and one that is slow. */

const WRITES = ["insertOne", "updateOne", "updateMany", "findOneAndUpdate", "deleteOne"] as const;
type Write = (typeof WRITES)[number];
type Call = (...args: unknown[]) => Promise<unknown>;

export class Crash extends Error {
	constructor() {
		super("the process stopped here");
	}
}

type Fault = (write: { collection: string; run: () => Promise<unknown>; args: unknown[] }) => Promise<unknown>;

function onEveryWrite(fault: Fault): () => void {
	const driver = mongoose.mongo.Collection.prototype as unknown as Record<Write, Call> & { collectionName: string };
	const originals = WRITES.map((name) => [name, driver[name]] as const);
	for (const [name, original] of originals) {
		driver[name] = function (this: { collectionName: string }, ...args: unknown[]) {
			return fault({ collection: this.collectionName, args, run: () => original.apply(this, args) });
		};
	}
	return () => {
		for (const [name, original] of originals) driver[name] = original;
	};
}

/**
 * Stops at the write numbered `at`, before it is sent or after it landed, and lets nothing after it through, as a
 * process that died does. Answers whether the work got that far.
 */
export async function stoppingAt(at: number, when: "before" | "after", work: () => Promise<unknown>): Promise<boolean> {
	let seen = 0;
	const restore = onEveryWrite(async ({ run }) => {
		seen += 1;
		if (seen < at) return run();
		if (seen === at && when === "after") await run();
		throw new Crash();
	});
	try {
		await work().catch(() => undefined);
	} finally {
		restore();
	}
	return seen >= at;
}

/** Fails a share of all writes, half of them after they landed, for as long as `work` runs. */
export async function withCrashes(share: number, roll: () => number, work: () => Promise<unknown>): Promise<number> {
	let crashes = 0;
	const restore = onEveryWrite(async ({ run }) => {
		const drawn = roll();
		if (drawn >= share) return run();
		crashes += 1;
		if (drawn < share / 2) await run();
		throw new Crash();
	});
	try {
		await work();
	} finally {
		restore();
	}
	return crashes;
}

export interface HeldWrite {
	/** Settles once a write matching was asked for and is being held back. */
	reached: Promise<void>;
	/** Sends it at last. */
	release: () => void;
	restore: () => void;
}

/** Holds back the first write to `collection` that `matches`, as a worker does that went to sleep before it. */
export function holdBack(collection: string, matches: (args: unknown[]) => boolean): HeldWrite {
	let taken = false;
	let reach: () => void = () => undefined;
	let release: () => void = () => undefined;
	const reached = new Promise<void>((resolve) => (reach = resolve));
	const released = new Promise<void>((resolve) => (release = resolve));
	const restore = onEveryWrite(async (write) => {
		if (!taken && write.collection === collection && matches(write.args)) {
			taken = true;
			reach();
			await released;
		}
		return write.run();
	});
	return { reached, release: () => release(), restore };
}

/** Numbers between 0 and 1 that are the same on every run, so a failure can be repeated. */
export function seeded(seed: number): () => number {
	let state = seed;
	return () => {
		state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
		return state / 2_147_483_648;
	};
}
