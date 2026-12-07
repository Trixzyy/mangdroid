export const MEGABYTE = 1_024 * 1_024;

/** A copy of a file someone posted, held so the log can show it once the message is gone. */
export interface HeldFile {
	attachmentId: string;
	name: string;
	data: Buffer;
	spoiler: boolean;
}

export interface HeldMessage {
	guildId: string;
	authorId: string;
	/** From an age-restricted channel, so it may only be re-posted into one. */
	adultOnly: boolean;
	files: HeldFile[];
	expiresAt: number;
}

interface Entry extends HeldMessage {
	bytes: number;
}

const sizeOf = (files: HeldFile[]): number => files.reduce((sum, file) => sum + file.data.byteLength, 0);

/**
 * Media copied as it was posted, in memory only, oldest first out: past its time, past its server's share or past
 * the bot's whole limit. A restart empties it, which the log says rather than pretending.
 */
export class MediaCache {
	// A Map keeps insertion order, which is age order, so the first entry is always the oldest.
	readonly #entries = new Map<string, Entry>();
	readonly #guildBytes = new Map<string, number>();
	#total = 0;

	constructor(
		private readonly totalLimit: number,
		private readonly guildLimit: number,
		private readonly now: () => number = Date.now,
	) {}

	get bytes(): number {
		return this.#total;
	}

	/** Whether anything at all may be held, so a host that set the limit to nothing downloads nothing. */
	get open(): boolean {
		return this.totalLimit > 0 && this.guildLimit > 0;
	}

	/** Holds a message's files, making room by dropping the oldest; false when they could never fit. */
	hold(messageId: string, message: HeldMessage): boolean {
		this.#sweep();
		const bytes = sizeOf(message.files);
		if (message.files.length === 0 || bytes > this.guildLimit || bytes > this.totalLimit) return false;

		this.#drop(messageId);
		for (const [id, entry] of this.#entries) {
			if ((this.#guildBytes.get(message.guildId) ?? 0) + bytes <= this.guildLimit) break;
			if (entry.guildId === message.guildId) this.#drop(id);
		}
		for (const id of this.#entries.keys()) {
			if (this.#total + bytes <= this.totalLimit) break;
			this.#drop(id);
		}

		this.#entries.set(messageId, { ...message, bytes });
		this.#total += bytes;
		this.#guildBytes.set(message.guildId, (this.#guildBytes.get(message.guildId) ?? 0) + bytes);
		return true;
	}

	/** Hands back a message's files and forgets them; with ids, only those, keeping the rest for a later edit. */
	take(messageId: string, attachmentIds?: readonly string[]): HeldMessage | null {
		this.#sweep();
		const entry = this.#entries.get(messageId);
		if (entry === undefined) return null;

		if (attachmentIds === undefined) {
			this.#drop(messageId);
			return entry;
		}
		const taken = entry.files.filter((file) => attachmentIds.includes(file.attachmentId));
		const kept = entry.files.filter((file) => !attachmentIds.includes(file.attachmentId));
		this.#drop(messageId);
		if (kept.length > 0) this.hold(messageId, { ...entry, files: kept });
		return taken.length === 0 ? null : { ...entry, files: taken };
	}

	/** Delete my data: everything this person posted goes at once. */
	forgetUser(userId: string): void {
		for (const [id, entry] of this.#entries) if (entry.authorId === userId) this.#drop(id);
	}

	/** A server that turned copies off, or removed the bot, keeps nothing. */
	forgetGuild(guildId: string): void {
		for (const [id, entry] of this.#entries) if (entry.guildId === guildId) this.#drop(id);
	}

	clear(): void {
		this.#entries.clear();
		this.#guildBytes.clear();
		this.#total = 0;
	}

	#sweep(): void {
		const now = this.now();
		for (const [id, entry] of this.#entries) if (entry.expiresAt <= now) this.#drop(id);
	}

	#drop(messageId: string): void {
		const entry = this.#entries.get(messageId);
		if (entry === undefined) return;
		this.#entries.delete(messageId);
		this.#total -= entry.bytes;
		const left = (this.#guildBytes.get(entry.guildId) ?? 0) - entry.bytes;
		if (left > 0) this.#guildBytes.set(entry.guildId, left);
		else this.#guildBytes.delete(entry.guildId);
	}
}
