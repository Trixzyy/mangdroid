import { readFileSync } from "node:fs";
import { join } from "node:path";
import { EMOJI_DIST } from "../../scripts/emojiFiles";
import {
	type EmojiApi,
	localEmoji,
	planSync,
	type RemoteEmoji,
	runSync,
	type SyncState,
	withRetry,
} from "../../scripts/emojiSync";
import { syncArgs } from "../../scripts/sync-emoji";

const png = readFileSync(join(EMOJI_DIST, "md_check.png"));
const otherPng = readFileSync(join(EMOJI_DIST, "md_cross.png"));
const gif = readFileSync(join(EMOJI_DIST, "md_star_anim.gif"));

const check = localEmoji("md_check", false, png);
const fresh = localEmoji("md_cross", false, otherPng);
const star = localEmoji("md_star_anim", true, gif);
const changed = localEmoji("md_star_anim", true, readFileSync(join(EMOJI_DIST, "md_gift_anim.gif")));

const OPTIONS = { force: false, prune: false, only: null };

/** A Discord that remembers what it holds, and records every call that changed it. */
function fakeDiscord(start: RemoteEmoji[]): EmojiApi & { held: RemoteEmoji[]; calls: string[] } {
	let next = 100;
	const held = [...start];
	const calls: string[] = [];
	return {
		held,
		calls,
		list: () => Promise.resolve([...held]),
		create(name) {
			calls.push(`create ${name}`);
			next += 1;
			const made = { id: String(next), name, animated: name.endsWith("_anim") };
			held.push(made);
			return Promise.resolve(made);
		},
		remove(id) {
			calls.push(`remove ${id}`);
			held.splice(
				held.findIndex((emoji) => emoji.id === id),
				1,
			);
			return Promise.resolve();
		},
	};
}

const now = { dryRun: false, sleep: () => Promise.resolve() };

describe("emoji sync", () => {
	const remote: RemoteEmoji[] = [
		{ id: "1", name: "md_check", animated: false },
		{ id: "2", name: "md_star_anim", animated: true },
		{ id: "3", name: "md_gone", animated: false },
		{ id: "4", name: "party_parrot", animated: true },
	];
	const state: SyncState = {
		applicationId: "app",
		emojis: { md_check: { id: "1", hash: check.hash }, md_star_anim: { id: "2", hash: star.hash } },
	};

	it("uploads new icons, replaces changed ones, skips the rest and only warns about leftovers", async () => {
		const plan = planSync([check, fresh, changed], remote, state, OPTIONS);
		expect(plan.problems).toEqual([]);
		expect(plan.steps.map((step) => `${step.name} ${step.action}`)).toEqual([
			"md_check skip",
			"md_cross upload",
			"md_gone leftover",
			"md_star_anim replace",
		]);

		const discord = fakeDiscord(remote);
		const run = await runSync(plan, discord, state, now);
		expect(discord.calls).toEqual(["create md_cross", "remove 2", "create md_star_anim"]);
		expect(run.failed).toBe(0);
		expect(run.state.emojis.md_star_anim).toEqual({ id: "102", hash: changed.hash });
		expect(discord.held.map((emoji) => emoji.name)).toContain("party_parrot");
	});

	it("deletes leftovers only with --prune, and never an emoji outside md_", async () => {
		const plan = planSync([check, star], remote, state, { ...OPTIONS, prune: true });
		const discord = fakeDiscord(remote);
		await runSync(plan, discord, state, now);
		expect(discord.calls).toEqual(["remove 3"]);
		expect(discord.held.map((emoji) => emoji.name).sort()).toEqual(["md_check", "md_star_anim", "party_parrot"]);
	});

	it("changes nothing on a dry run, though it reports what it would do", async () => {
		const plan = planSync([check, fresh, changed], remote, state, { ...OPTIONS, prune: true });
		const discord = fakeDiscord(remote);
		const run = await runSync(plan, discord, state, { ...now, dryRun: true });
		expect(discord.calls).toEqual([]);
		expect(run.results.map((result) => result.action)).toEqual(["skip", "upload", "delete", "replace"]);
	});

	it("counts an existing name as unchanged without a state file, unless forced", () => {
		const actionOf = (options: typeof OPTIONS): string | undefined =>
			planSync([changed], remote, null, options).steps.find((step) => step.name === "md_star_anim")?.action;
		expect(actionOf(OPTIONS)).toBe("skip");
		expect(actionOf({ ...OPTIONS, force: true })).toBe("replace");
	});

	it("keeps to the names given with --only, and refuses a name outside md_", () => {
		const only = planSync([check, fresh, changed], remote, state, { ...OPTIONS, only: ["md_cross"] });
		expect(only.steps.map((step) => step.name)).toEqual(["md_cross"]);
		expect(planSync([check], remote, state, { ...OPTIONS, only: ["party_parrot"] }).problems).toEqual([
			"party_parrot: only md_ emojis are synced",
		]);
	});

	/** A bad file or a full application stops the run before any call, so a half-synced set is never left behind. */
	it("refuses a bad name, a wrong type and a full application before changing anything", async () => {
		const wrong = localEmoji("md_bad_anim", true, png);
		const named = localEmoji("Bad Name", false, png);
		const full = Array.from({ length: 2_000 }, (_, at) => ({
			id: String(at),
			name: `x${String(at)}`,
			animated: false,
		}));
		const plan = planSync([wrong, named, fresh], full, null, OPTIONS);
		expect(plan.problems).toEqual(
			expect.arrayContaining([
				"md_bad_anim: expected a GIF",
				"Bad Name: a name must be 2-32 lowercase letters, digits or underscores",
				"Bad Name: every icon's name starts with md_",
				"the application would hold 2003 emojis, over Discord's 2000",
			]),
		);
		const discord = fakeDiscord([]);
		await expect(runSync(plan, discord, { applicationId: "app", emojis: {} }, now)).rejects.toThrow("Refusing");
		expect(discord.calls).toEqual([]);
	});

	it("carries on past one failure and reports it", async () => {
		const discord = fakeDiscord([]);
		discord.create = (name) =>
			name === "md_check"
				? Promise.reject(Object.assign(new Error("Invalid Form Body"), { status: 400 }))
				: Promise.resolve({ id: "9", name, animated: false });
		const run = await runSync(
			planSync([check, fresh], [], null, OPTIONS),
			discord,
			{ applicationId: "a", emojis: {} },
			now,
		);
		expect(run.failed).toBe(1);
		expect(run.results).toEqual([
			{ name: "md_check", action: "upload", error: "Invalid Form Body" },
			{ name: "md_cross", action: "upload", id: "9" },
		]);
	});

	it("retries a rate limit or a server error with backoff, and nothing else", async () => {
		const waits: number[] = [];
		const sleep = (ms: number): Promise<void> => {
			waits.push(ms);
			return Promise.resolve();
		};
		let tries = 0;
		const busy = (): Promise<string> => {
			tries += 1;
			return tries < 3
				? Promise.reject(Object.assign(new Error("busy"), { status: tries === 1 ? 429 : 503 }))
				: Promise.resolve("ok");
		};
		await expect(withRetry(busy, sleep)).resolves.toBe("ok");
		expect(waits).toEqual([1_000, 2_000]);
		await expect(
			withRetry(() => Promise.reject(Object.assign(new Error("no"), { status: 403 })), sleep),
		).rejects.toThrow("no");
		expect(waits).toHaveLength(2);
	});

	it("reads its flags", () => {
		expect(syncArgs(["--dry-run", "--prune", "--only", "md_a, md_b"])).toEqual({
			dev: false,
			dryRun: true,
			force: false,
			prune: true,
			only: ["md_a", "md_b"],
		});
		expect(syncArgs(["--only=md_a", "--dev"]).only).toEqual(["md_a"]);
		expect(() => syncArgs(["--purge"])).toThrow("Unknown option --purge");
	});
});
