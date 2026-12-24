import { CACHE } from "@config/constants";
import { databaseLost } from "@database/connectionState.util";

/**
 * What a repository read, kept a while because it is asked on every message or command; a read that a write overtook
 * is answered but not kept, so the cache can never go on holding what the write replaced.
 */
export class ReadCache<T> {
	/** Every cache made, so one server's settings can be dropped from all of them after its ids were rewritten. */
	private static readonly all = new Set<ReadCache<unknown>>();

	static forgetGuild(guildId: string): void {
		for (const cache of ReadCache.all) {
			for (const key of [...cache.entries.keys()]) {
				if (key === guildId || key.startsWith(`${guildId}:`)) cache.forget(key);
			}
		}
	}

	private readonly entries = new Map<string, { value: T; expiresAt: number }>();
	/** Counts every write, so a read can tell whether one landed while it was waiting on the database. */
	private writes = 0;

	constructor(
		private readonly ttlMs: number = CACHE.guildSettingsTtlMs,
		private readonly maxEntries: number = CACHE.guildSettingsMaxEntries,
	) {
		ReadCache.all.add(this);
	}

	/** Reads already on their way, so a burst of commands after an entry runs out is one query, not one each. */
	private readonly loading = new Map<string, Promise<T>>();

	async read(key: string, load: () => Promise<T>): Promise<T> {
		const cached = this.entries.get(key);
		const now = Date.now();
		// While the database is away an old answer is worth more than waiting for none.
		if (cached !== undefined && (cached.expiresAt > now || databaseLost())) return cached.value;

		// Just past its time, the old answer is given while a fresh one is read, so no command waits on the database.
		if (cached !== undefined && cached.expiresAt + this.ttlMs > now) {
			this.load(key, load).catch(() => undefined);
			return cached.value;
		}

		return this.load(key, load);
	}

	private load(key: string, load: () => Promise<T>): Promise<T> {
		const waiting = this.loading.get(key);
		if (waiting !== undefined) return waiting;

		const writesBefore = this.writes;
		const reading = load()
			.then((value) => {
				if (this.writes === writesBefore) this.keep(key, value);
				return value;
			})
			.finally(() => this.loading.delete(key));
		this.loading.set(key, reading);
		return reading;
	}

	/** After a write that knows what it stored. */
	set(key: string, value: T): T {
		this.writes += 1;
		this.keep(key, value);
		return value;
	}

	/** After a write, never before it, or a read in between would keep what the write was replacing. */
	forget(key: string): void {
		this.writes += 1;
		this.entries.delete(key);
		this.loading.delete(key);
	}

	clear(): void {
		this.writes += 1;
		this.entries.clear();
		this.loading.clear();
	}

	get size(): number {
		return this.entries.size;
	}

	private keep(key: string, value: T): void {
		// Bounded, so a cache keyed by server or person cannot grow for as long as the bot runs.
		if (this.entries.size >= this.maxEntries && !this.entries.has(key)) this.entries.clear();
		this.entries.set(key, { value, expiresAt: Date.now() + this.ttlMs });
	}
}
