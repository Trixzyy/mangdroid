import { contentHash, duplicateNames, EMOJI_LIMITS, fileProblems, type ManifestEntry } from "./emojiFiles";

/** Plans and carries out an upload of the icon set to one application's emojis, touching nothing outside `md_`. */

export const SYNC_PREFIX = "md_";

export interface RemoteEmoji {
	readonly id: string;
	readonly name: string;
	readonly animated: boolean;
}

/** The three calls a sync makes, so a test can stand in for Discord. */
export interface EmojiApi {
	list(): Promise<RemoteEmoji[]>;
	create(name: string, image: string): Promise<RemoteEmoji>;
	remove(id: string): Promise<void>;
}

export interface LocalEmoji {
	readonly name: string;
	readonly animated: boolean;
	readonly bytes: Uint8Array;
	readonly hash: string;
}

/** What was last uploaded to one application, so a changed image is told apart from one that was only renamed nowhere. */
export interface SyncState {
	readonly applicationId: string;
	readonly emojis: Record<string, { readonly id: string; readonly hash: string }>;
}

export interface SyncOptions {
	readonly force: boolean;
	readonly prune: boolean;
	/** Restricts the run to these names; null is every icon. */
	readonly only: readonly string[] | null;
}

export type SyncAction = "upload" | "replace" | "skip" | "delete" | "leftover";

export interface SyncStep {
	readonly name: string;
	readonly action: SyncAction;
	/** The emoji already on Discord, for a replace, a skip, a delete or a leftover. */
	readonly remote?: RemoteEmoji;
	readonly local?: LocalEmoji;
}

export interface SyncPlan {
	readonly steps: readonly SyncStep[];
	/** Anything here stops the run before a single call changes Discord. */
	readonly problems: readonly string[];
}

export function isOurs(name: string): boolean {
	return name.startsWith(SYNC_PREFIX);
}

export function localEmoji(name: string, animated: boolean, bytes: Uint8Array): LocalEmoji {
	return { name, animated, bytes, hash: contentHash(bytes) };
}

/** Compares the built set with what the application holds, and refuses anything Discord would refuse. */
export function planSync(
	local: readonly LocalEmoji[],
	remote: readonly RemoteEmoji[],
	state: SyncState | null,
	options: SyncOptions,
): SyncPlan {
	const problems: string[] = [];
	for (const name of duplicateNames(local.map((emoji) => emoji.name))) problems.push(`${name}: named twice`);
	for (const emoji of local) problems.push(...fileProblems(emoji.name, emoji.animated, emoji.bytes));

	const ours = remote.filter((emoji) => isOurs(emoji.name));
	const wanted = options.only === null ? null : new Set(options.only);
	if (wanted !== null)
		for (const name of wanted) {
			if (!isOurs(name)) problems.push(`${name}: only md_ emojis are synced`);
			else if (!local.some((emoji) => emoji.name === name) && !ours.some((emoji) => emoji.name === name))
				problems.push(`${name}: not in the manifest or on Discord`);
		}
	const inScope = (name: string): boolean => wanted === null || wanted.has(name);

	const remoteByName = new Map(ours.map((emoji) => [emoji.name, emoji]));
	const localNames = new Set(local.map((emoji) => emoji.name));
	const steps: SyncStep[] = [];

	for (const emoji of local) {
		if (!inScope(emoji.name)) continue;
		const existing = remoteByName.get(emoji.name);
		if (existing === undefined) {
			steps.push({ name: emoji.name, action: "upload", local: emoji });
			continue;
		}
		const known = state?.emojis[emoji.name];
		const changed = options.force || (known?.id === existing.id && known.hash !== emoji.hash);
		steps.push({ name: emoji.name, action: changed ? "replace" : "skip", remote: existing, local: emoji });
	}

	for (const emoji of ours) {
		if (localNames.has(emoji.name) || !inScope(emoji.name)) continue;
		steps.push({ name: emoji.name, action: options.prune ? "delete" : "leftover", remote: emoji });
	}

	const added = steps.filter((step) => step.action === "upload").length;
	const removed = steps.filter((step) => step.action === "delete").length;
	if (remote.length + added - removed > EMOJI_LIMITS.perApplication)
		problems.push(
			`the application would hold ${String(remote.length + added - removed)} emojis, over Discord's ${String(EMOJI_LIMITS.perApplication)}`,
		);

	return { steps: steps.sort((a, b) => a.name.localeCompare(b.name)), problems };
}

export interface StepResult {
	readonly name: string;
	readonly action: SyncAction;
	readonly id?: string;
	readonly error?: string;
}

export interface RunResult {
	readonly results: readonly StepResult[];
	readonly state: SyncState;
	readonly failed: number;
}

function statusOf(error: unknown): number | undefined {
	if (typeof error !== "object" || error === null || !("status" in error)) return undefined;
	return typeof error.status === "number" ? error.status : undefined;
}

/** A 429 or a 5xx is Discord being busy, so it is worth asking again; anything else is an answer. */
export function worthRetrying(error: unknown): boolean {
	const status = statusOf(error);
	return status === 429 || (status !== undefined && status >= 500);
}

export const RETRY_DELAYS_MS = [1_000, 2_000, 4_000, 8_000] as const;

export async function withRetry<T>(
	call: () => Promise<T>,
	sleep: (ms: number) => Promise<void>,
	delays: readonly number[] = RETRY_DELAYS_MS,
): Promise<T> {
	for (let attempt = 0; ; attempt += 1) {
		try {
			return await call();
		} catch (error) {
			const delay = delays[attempt];
			if (delay === undefined || !worthRetrying(error)) throw error;
			await sleep(delay);
		}
	}
}

export function dataUri(emoji: LocalEmoji): string {
	return `data:image/${emoji.animated ? "gif" : "png"};base64,${Buffer.from(emoji.bytes).toString("base64")}`;
}

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** Carries out a plan one emoji at a time, so one refusal costs that emoji and never the rest. */
export async function runSync(
	plan: SyncPlan,
	api: EmojiApi,
	previous: SyncState,
	options: { readonly dryRun: boolean; readonly sleep: (ms: number) => Promise<void> },
): Promise<RunResult> {
	if (plan.problems.length > 0) throw new Error(`Refusing to sync:\n${plan.problems.join("\n")}`);

	const emojis = { ...previous.emojis };
	const results: StepResult[] = [];

	for (const step of plan.steps) {
		if (!isOurs(step.name)) continue;
		const { action, local, remote } = step;

		if (action === "skip" || action === "leftover" || options.dryRun) {
			if (action === "skip" && local !== undefined && remote !== undefined)
				emojis[step.name] = { id: remote.id, hash: emojis[step.name]?.hash ?? local.hash };
			results.push(remote === undefined ? { name: step.name, action } : { name: step.name, action, id: remote.id });
			continue;
		}

		try {
			if ((action === "replace" || action === "delete") && remote !== undefined) {
				if (!isOurs(remote.name)) throw new Error(`${remote.name} is not an md_ emoji`);
				await withRetry(() => api.remove(remote.id), options.sleep);
				delete emojis[step.name];
			}
			if ((action === "upload" || action === "replace") && local !== undefined) {
				const made = await withRetry(() => api.create(local.name, dataUri(local)), options.sleep);
				emojis[step.name] = { id: made.id, hash: local.hash };
				results.push({ name: step.name, action, id: made.id });
			} else results.push({ name: step.name, action });
		} catch (error) {
			results.push({ name: step.name, action, error: messageOf(error) });
		}
	}

	return {
		results,
		state: { applicationId: previous.applicationId, emojis },
		failed: results.filter((result) => result.error !== undefined).length,
	};
}

/** The manifest's entries as files to send, read through the caller's file reader. */
export function readLocal(manifest: readonly ManifestEntry[], read: (file: string) => Uint8Array): LocalEmoji[] {
	return manifest.map((entry) => localEmoji(entry.name, entry.animated, read(entry.file)));
}
