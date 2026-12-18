import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { REST, Routes } from "discord.js";
import { EMOJI_DIST, EMOJI_MANIFEST, EMOJI_SYNC_STATE, type ManifestEntry } from "./emojiFiles";
import {
	type EmojiApi,
	isOurs,
	planSync,
	readLocal,
	type RemoteEmoji,
	runSync,
	type StepResult,
	type SyncOptions,
	type SyncState,
} from "./emojiSync";
import { loadEnv } from "@config/env";
import { painter } from "@core/terminal";
import { printStartupFailure } from "@lib/bot/startupFailure.util";

/** Uploads assets/emoji/dist to the bot's application emojis: `npm run emoji:sync -- [--dev] [--dry-run] [--force] [--prune] [--only md_a,md_b]`. */

const paint = painter();

export interface SyncArgs extends SyncOptions {
	readonly dev: boolean;
	readonly dryRun: boolean;
}

export function syncArgs(argv: readonly string[]): SyncArgs {
	const onlyAt = argv.findIndex((arg) => arg === "--only" || arg.startsWith("--only="));
	const onlyText = onlyAt === -1 ? null : (argv[onlyAt]?.split("=")[1] ?? argv[onlyAt + 1] ?? "");
	const known = new Set(["--dev", "--dry-run", "--force", "--prune", "--only"]);
	const unknown = argv.filter(
		(arg, at) =>
			arg.startsWith("--") && !known.has(arg) && !arg.startsWith("--only=") && (onlyAt === -1 || at !== onlyAt + 1),
	);
	if (unknown.length > 0) throw new Error(`Unknown option ${unknown.join(", ")}`);
	return {
		dev: argv.includes("--dev"),
		dryRun: argv.includes("--dry-run"),
		force: argv.includes("--force"),
		prune: argv.includes("--prune"),
		only:
			onlyText === null
				? null
				: onlyText
						.split(",")
						.map((name) => name.trim())
						.filter((name) => name !== ""),
	};
}

/** Discord's own REST client, which already waits out rate limits; only `md_` names ever reach create or remove. */
export function discordEmojiApi(rest: REST, applicationId: string): EmojiApi {
	return {
		async list() {
			const answer = (await rest.get(Routes.applicationEmojis(applicationId))) as {
				items: { id: string; name: string; animated?: boolean }[];
			};
			return answer.items.map((item) => ({ id: item.id, name: item.name, animated: item.animated === true }));
		},
		async create(name, image) {
			if (!isOurs(name)) throw new Error(`${name} is not an md_ emoji`);
			const made = (await rest.post(Routes.applicationEmojis(applicationId), { body: { name, image } })) as {
				id: string;
				name: string;
				animated?: boolean;
			};
			return { id: made.id, name: made.name, animated: made.animated === true };
		},
		async remove(id) {
			await rest.delete(Routes.applicationEmoji(applicationId, id));
		},
	};
}

function statePath(applicationId: string): string {
	return join(EMOJI_SYNC_STATE, `${applicationId}.json`);
}

function readState(applicationId: string): SyncState | null {
	const path = statePath(applicationId);
	if (!existsSync(path)) return null;
	const stored = JSON.parse(readFileSync(path, "utf8")) as SyncState;
	return stored.applicationId === applicationId ? stored : null;
}

const ACTION_LOOK: Record<StepResult["action"], (text: string) => string> = {
	upload: paint.green,
	replace: paint.yellow,
	skip: paint.dim,
	delete: paint.red,
	leftover: paint.yellow,
};

export function resultTable(results: readonly StepResult[], dryRun: boolean): string[] {
	const width = Math.max(4, ...results.map((result) => result.name.length));
	return [
		`  ${"Name".padEnd(width)}  ${"Action".padEnd(10)}  ID`,
		...results.map((result) => {
			const action = `${result.action}${dryRun && result.action !== "skip" && result.action !== "leftover" ? "?" : ""}`;
			const end = result.error === undefined ? (result.id ?? "") : paint.red(`failed: ${result.error}`);
			return `  ${result.name.padEnd(width)}  ${ACTION_LOOK[result.action](action.padEnd(10))}  ${end}`;
		}),
	];
}

async function main(): Promise<void> {
	const args = syncArgs(process.argv.slice(2));
	if (args.dev) process.env.NODE_ENV = "development";
	const env = loadEnv();

	const manifest = JSON.parse(readFileSync(EMOJI_MANIFEST, "utf8")) as ManifestEntry[];
	const local = readLocal(manifest, (file) => readFileSync(join(EMOJI_DIST, file)));
	const api = discordEmojiApi(new REST({ version: "10" }).setToken(env.DISCORD_TOKEN), env.DISCORD_CLIENT_ID);

	const remote: RemoteEmoji[] = await api.list();
	const state = args.force ? null : readState(env.DISCORD_CLIENT_ID);
	const plan = planSync(local, remote, state, args);

	console.log(
		`\n  Application ${env.DISCORD_CLIENT_ID} holds ${String(remote.length)} emojis, ${String(remote.filter((emoji) => isOurs(emoji.name)).length)} of them md_.${args.dryRun ? paint.cyan(" Dry run: nothing will change.") : ""}\n`,
	);
	if (plan.problems.length > 0) {
		for (const problem of plan.problems) console.error(`  ${paint.red("✗")} ${problem}`);
		console.error(`\n  Nothing was changed.`);
		process.exitCode = 1;
		return;
	}

	const run = await runSync(plan, api, state ?? { applicationId: env.DISCORD_CLIENT_ID, emojis: {} }, {
		dryRun: args.dryRun,
		sleep: (ms) => wait(ms),
	});
	for (const line of resultTable(run.results, args.dryRun)) console.log(line);

	const count = (action: StepResult["action"]): number =>
		run.results.filter((result) => result.action === action && result.error === undefined).length;
	console.log(
		`\n  ${String(count("upload"))} uploaded, ${String(count("replace"))} replaced, ${String(count("skip"))} unchanged, ${String(count("delete"))} deleted, ${String(run.failed)} failed.`,
	);
	if (count("leftover") > 0)
		console.log(
			`  ${paint.yellow("⚠")} ${String(count("leftover"))} md_ emojis are not in the manifest. Pass --prune to delete them.`,
		);

	if (!args.dryRun) {
		mkdirSync(EMOJI_SYNC_STATE, { recursive: true });
		writeFileSync(statePath(env.DISCORD_CLIENT_ID), `${JSON.stringify(run.state, null, "\t")}\n`);
		console.log(`  Restart the bot to use the new IDs.`);
	}
	if (run.failed > 0) process.exitCode = 1;
}

if (require.main === module)
	main().catch((error: unknown) => {
		printStartupFailure(error);
		process.exitCode = 1;
	});
