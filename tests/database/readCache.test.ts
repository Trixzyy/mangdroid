import { databaseLost } from "@database/connectionState.util";
import { ReadCache } from "@database/readCache.util";

jest.mock("@database/connectionState.util", () => ({ databaseLost: jest.fn(() => false) }));

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
	let resolve: (value: T) => void = () => undefined;
	const promise = new Promise<T>((done) => (resolve = done));
	return { promise, resolve };
}

describe("ReadCache", () => {
	it("answers a second read from memory until the entry runs out", async () => {
		jest.useFakeTimers();
		const cache = new ReadCache<string>(1_000);
		const load = jest.fn(() => Promise.resolve("stored"));

		await cache.read("guild", load);
		await cache.read("guild", load);
		jest.advanceTimersByTime(1_001);
		await cache.read("guild", load);
		jest.useRealTimers();

		expect(load).toHaveBeenCalledTimes(2);
	});

	/** The word filter and the link filter read their settings here, so they go on working through an outage. */
	it("goes on answering with what it last read while the database is away", async () => {
		jest.useFakeTimers();
		const cache = new ReadCache<string>(1_000);
		await cache.read("guild", () => Promise.resolve("stored"));
		jest.advanceTimersByTime(60_000);
		jest.mocked(databaseLost).mockReturnValue(true);
		const load = jest.fn(() => Promise.reject(new Error("away")));

		expect(await cache.read("guild", load)).toBe("stored");
		expect(load).not.toHaveBeenCalled();
		jest.mocked(databaseLost).mockReturnValue(false);
		jest.useRealTimers();
	});

	/** A read that left before a save and came back after it kept the old value, so the save looked undone for minutes. */
	it("does not keep a read that a write overtook", async () => {
		const cache = new ReadCache<string>();
		const slow = deferred<string>();

		const reading = cache.read("guild", () => slow.promise);
		cache.forget("guild");
		slow.resolve("before the save");

		expect(await reading).toBe("before the save");
		expect(await cache.read("guild", () => Promise.resolve("after the save"))).toBe("after the save");
	});

	it("keeps what a write says it stored, and forgets on request", async () => {
		const cache = new ReadCache<string>();
		cache.set("guild", "written");

		expect(await cache.read("guild", () => Promise.resolve("read"))).toBe("written");
		cache.forget("guild");
		expect(await cache.read("guild", () => Promise.resolve("read"))).toBe("read");
	});

	it("never holds more than its bound", async () => {
		const cache = new ReadCache<number>(60_000, 3);
		for (const key of ["a", "b", "c", "d", "e"]) await cache.read(key, () => Promise.resolve(1));

		expect(cache.size).toBeLessThanOrEqual(3);
	});

	/** Every five minutes each server's first command waited on MongoDB again, which on a slow day was past 3 seconds. */
	it("answers just past an entry's time with the old value while a fresh one is read", async () => {
		jest.useFakeTimers();
		const cache = new ReadCache<string>(1_000);
		await cache.read("guild", () => Promise.resolve("old"));
		jest.advanceTimersByTime(1_500);

		const fresh = deferred<string>();
		const answered = await cache.read("guild", () => fresh.promise);
		fresh.resolve("new");
		await Promise.resolve();
		await Promise.resolve();
		const after = await cache.read("guild", () => Promise.resolve("unused"));

		jest.advanceTimersByTime(5_000);
		const longGone = await cache.read("guild", () => Promise.resolve("read again"));
		jest.useRealTimers();

		expect([answered, after, longGone]).toEqual(["old", "new", "read again"]);
	});

	it("reads once for a burst of commands, and keeps the old value when the fresh read fails", async () => {
		const cache = new ReadCache<string>();
		const slow = deferred<string>();
		const load = jest.fn(() => slow.promise);

		const burst = Promise.all([cache.read("guild", load), cache.read("guild", load), cache.read("guild", load)]);
		slow.resolve("stored");

		expect(await burst).toEqual(["stored", "stored", "stored"]);
		expect(load).toHaveBeenCalledTimes(1);

		jest.useFakeTimers();
		const short = new ReadCache<string>(1_000);
		await short.read("guild", () => Promise.resolve("kept"));
		jest.advanceTimersByTime(1_500);
		const failing = await short.read("guild", () => Promise.reject(new Error("Atlas is down")));
		jest.useRealTimers();
		expect(failing).toBe("kept");
	});
});

describe("ReadCache.forgetGuild", () => {
	/** Undo moves the bot's settings to recreated ids, and a cached setting would keep pointing at the deleted ones. */
	it("drops one server's entries from every cache, and nobody else's", async () => {
		const prefixes = new ReadCache<string>();
		const members = new ReadCache<string>();
		await prefixes.read("900000000000000001", () => Promise.resolve("a"));
		await prefixes.read("900000000000000002", () => Promise.resolve("b"));
		await members.read("900000000000000001:100000000000000001", () => Promise.resolve("c"));

		ReadCache.forgetGuild("900000000000000001");

		const load = jest.fn(() => Promise.resolve("fresh"));
		expect(await prefixes.read("900000000000000001", load)).toBe("fresh");
		expect(await members.read("900000000000000001:100000000000000001", load)).toBe("fresh");
		expect(await prefixes.read("900000000000000002", load)).toBe("b");
		expect(load).toHaveBeenCalledTimes(2);
	});
});
