import { existsSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { relative } from "node:path";
import { parse } from "dotenv";
import { settingIn, withSetting } from "./address";
import { carryOn, confirm, say, step, Stop } from "./console";
import { docker } from "./docker";
import { has, run } from "./run";
import { connect } from "./server";
import { type DatabaseSettings, isLocal, localAddress, LOGINS } from "./settings";
import { repoRoot } from "@core/paths";
import { healthUrl, isHealthy } from "@lib/bot/healthProbe.util";

/** Finding the bot on this machine however it was started, and stopping and starting it the same way. */

export interface RunningBot {
	how: "docker" | "systemd" | "pm2" | "by hand" | "not running";
	/** False for one that was found but is stopped, which a move leaves stopped. */
	running: boolean;
	/** For a person: "the systemd service mangdroid". */
	called: string;
	/** The files a bot in Docker was brought up from. */
	composeFiles: string[];
	stop(): Promise<void>;
	start(): Promise<void>;
}

const LOCAL_OVERLAY = "docker-compose.local-db.yml";

interface Process {
	pid: number;
	command: string;
	service: string | null;
}

/** The unit in a line such as `0::/system.slice/mangdroid.service`; a login session's scope is not one. */
export function serviceIn(cgroup: string): string | null {
	const unit = /\/([^/\s]+\.service)\s*$/m.exec(cgroup)?.[1] ?? null;
	return unit === null || unit.startsWith("user@") || /^(docker|containerd|ssh|cron)/.test(unit) ? null : unit;
}

export function runsTheBot(command: string): boolean {
	return /(?:^|[\s/])(?:dist\/index\.js|src\/index\.ts)(?:\s|$)/.test(command);
}

/** The bot's own processes, by the folder they run in, so a second bot on the machine is never mistaken for this one. */
function processesHere(): Process[] {
	if (!existsSync("/proc/self/cgroup")) return [];
	return readdirSync("/proc")
		.filter((name) => /^\d+$/.test(name))
		.flatMap((name) => {
			try {
				const command = readFileSync(`/proc/${name}/cmdline`, "utf8").replaceAll("\0", " ").trim();
				if (!runsTheBot(command) || readlinkSync(`/proc/${name}/cwd`) !== repoRoot()) return [];
				const cgroup = readFileSync(`/proc/${name}/cgroup`, "utf8");
				return [{ pid: Number(name), command, service: serviceIn(cgroup) }];
			} catch {
				// It ended while it was being looked at, or belongs to another account.
				return [];
			}
		});
}

async function must(command: string, args: readonly string[]): Promise<void> {
	const ran = await run(command, args, { cwd: repoRoot() });
	if (ran.code !== 0) throw new Stop(`Could not run ${command} ${args[0] ?? ""}`, [ran.stderr.trim().slice(-400)]);
}

async function dockerBot(): Promise<RunningBot | null> {
	if (!(await has("docker"))) return null;
	const labels = ["com.docker.compose.project.config_files", "com.docker.compose.project"];
	const { stdout } = await docker([
		"ps",
		"-a",
		"--filter",
		"label=com.docker.compose.service=bot",
		"--filter",
		`label=com.docker.compose.project.working_dir=${repoRoot()}`,
		"--format",
		[...labels.map((label) => `{{.Label "${label}"}}`), "{{.State}}"].join("\t"),
	]);
	const [files = "", project = "", state = ""] = stdout.trim().split("\n")[0]?.split("\t") ?? [];
	if (project === "") return null;

	const composeFiles = files.split(",").map((file) => relative(repoRoot(), file));
	// Compose reads its files from `.env` when none is named, which is where a move changes them.
	const compose = (...args: string[]) => must("docker", ["compose", "-p", project, ...args]);
	return {
		how: "docker",
		running: state === "running",
		called: "the bot's Docker container",
		composeFiles,
		stop: () => compose("stop", "bot"),
		start: () => compose("up", "-d", "--no-deps", "--no-build", "bot"),
	};
}

interface Pm2Process {
	pid: number;
	name: string;
	pm_id: number;
	pm2_env?: { pm_cwd?: string };
}

/** pm2 can print a notice first, such as that it is out of date, whose colours and `[PM2]` hold a bracket as well. */
export function pm2Processes(stdout: string): Pm2Process[] {
	const start = stdout.indexOf("[{");
	return start === -1 ? [] : (JSON.parse(stdout.slice(start)) as Pm2Process[]);
}

async function pm2Bot(pids: readonly number[]): Promise<RunningBot | null> {
	const { code, stdout } = await run("pm2", ["jlist"]);
	if (code !== 0) return null;
	const mine = pm2Processes(stdout).find((item) => pids.includes(item.pid) || item.pm2_env?.pm_cwd === repoRoot());
	if (mine === undefined) return null;
	return {
		how: "pm2",
		running: mine.pid > 0,
		called: `${mine.name} in pm2`,
		composeFiles: [],
		stop: () => must("pm2", ["stop", String(mine.pm_id)]),
		start: () => must("pm2", ["restart", String(mine.pm_id)]),
	};
}

function serviceBot(service: string): RunningBot {
	const root = process.getuid?.() === 0;
	const systemctl = (action: string) =>
		root ? must("systemctl", [action, service]) : must("sudo", ["systemctl", action, service]);
	return {
		how: "systemd",
		running: true,
		called: `the service ${service.replace(/\.service$/, "")}`,
		composeFiles: [],
		stop: () => systemctl("stop"),
		start: () => systemctl("start"),
	};
}

async function waitUntil(done: () => boolean, forMs: number): Promise<boolean> {
	const giveUpAt = Date.now() + forMs;
	while (!done()) {
		carryOn();
		if (Date.now() > giveUpAt) return false;
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	return true;
}

const STOP_WAIT_MS = 10 * 60_000;

function handBot(running: boolean): RunningBot {
	return {
		how: running ? "by hand" : "not running",
		running,
		called: running ? "a bot started by hand" : "no running bot",
		composeFiles: [],
		stop: async () => {
			if (processesHere().length === 0) return;
			say("", "Stop the bot now, with Ctrl+C where it runs. This goes on by itself once it has stopped.");
			if (!(await waitUntil(() => processesHere().length === 0, STOP_WAIT_MS))) {
				throw new Stop("The bot is still running", ["Nothing was moved."]);
			}
		},
		start: async () => {
			say("", "Start the bot now, the way you usually do. This goes on by itself once it is up.");
			if (!(await waitUntil(() => processesHere().length > 0, STOP_WAIT_MS))) {
				throw new Stop("The bot was not started", ["It took longer than ten minutes."]);
			}
		},
	};
}

export async function findBot(): Promise<RunningBot> {
	const inDocker = await dockerBot();
	if (inDocker !== null) return inDocker;

	const processes = processesHere();
	const inPm2 = await pm2Bot(processes.map(({ pid }) => pid));
	if (inPm2 !== null) return inPm2;

	const service = processes.find((item) => item.service !== null)?.service ?? null;
	if (service !== null && !service.includes("pm2")) return serviceBot(service);
	return handBot(processes.length > 0);
}

/** The `.env` a bot needs to use `address`, with the files that let a bot in Docker reach a database on this machine. */
export function envFor(text: string, address: string, bot: RunningBot, onThisMachine: boolean): string {
	const next = withSetting(text, "MONGODB_URI", address);
	if (bot.how !== "docker") return next;
	if (!onThisMachine && settingIn(text, "COMPOSE_FILE") === null) return next;

	const separator = process.platform === "win32" ? ";" : ":";
	const named = settingIn(text, "COMPOSE_FILE")?.split(separator) ?? bot.composeFiles;
	const files = named.filter((file) => file !== LOCAL_OVERLAY);
	if (onThisMachine) files.push(LOCAL_OVERLAY);
	return withSetting(next, "COMPOSE_FILE", files.join(separator));
}

const HEALTHY_WITHIN_MS = 3 * 60_000;

/** Whether somebody signed in to the database here as the bot, which is what proves the bot really moved. */
async function botIsConnected(settings: DatabaseSettings): Promise<boolean> {
	const client = await connect(localAddress(settings, "root", "host", "admin"));
	try {
		const sessions = await client
			.db("admin")
			.aggregate([
				{ $currentOp: { allUsers: true, idleConnections: true } },
				{ $match: { "effectiveUsers.user": LOGINS.bot.user } },
				{ $limit: 1 },
			])
			.toArray();
		return sessions.length > 0;
	} finally {
		await client.close();
	}
}

async function answersHealthy(envText: string): Promise<boolean | null> {
	const env = parse(envText);
	const url = healthUrl({
		SITE_ENABLED: env.SITE_ENABLED !== "false",
		DASHBOARD_ENABLED: env.DASHBOARD_ENABLED === "true",
		DASHBOARD_PORT: Number(env.DASHBOARD_PORT ?? "") || 3_000,
		// Only this machine asks, and that is where a container's port is published too.
		DASHBOARD_BIND: "127.0.0.1",
	});
	if (url === null) return null;
	try {
		const answer = await fetch(url, { signal: AbortSignal.timeout(5_000) });
		return answer.ok && isHealthy(await answer.json());
	} catch {
		return false;
	}
}

/** Null once the bot is up, in Discord and on the database it was given, or what is still missing. */
export async function waitForBot(
	envText: string,
	address: string,
	settings: DatabaseSettings | null,
	forMs = HEALTHY_WITHIN_MS,
): Promise<string | null> {
	const giveUpAt = Date.now() + forMs;
	let missing: string | null = "it did not answer";

	while (Date.now() < giveUpAt) {
		carryOn();
		const health = await answersHealthy(envText);
		const moved = settings !== null && isLocal(address, settings) ? await botIsConnected(settings) : null;
		if (health !== false && moved !== false && (health ?? moved) !== null) return null;
		missing =
			moved === false ? "it has not signed in to this database" : "its health check does not say it is connected yet";
		// With the website off and the database elsewhere there is nothing to ask, so a person has to look.
		if (health === null && moved === null) {
			return (await confirm("Is the bot online in Discord and answering commands?"))
				? null
				: "you said it is not online";
		}
		await new Promise((resolve) => setTimeout(resolve, 2_000));
	}
	return missing;
}

/** Starts a bot that was running, and does not come back until it is up on the database it was given. */
export async function startOn(
	bot: RunningBot,
	text: string,
	address: string,
	settings: DatabaseSettings | null,
): Promise<void> {
	if (!bot.running) {
		step("skipped", "Bot", "it was not running, so it is left stopped");
		return;
	}
	await bot.start();
	step("working", "Starting", "waiting for the bot to be in Discord and on the database");
	const missing = await waitForBot(text, address, settings);
	if (missing !== null) throw new Stop("The bot did not come up", [`After three minutes ${missing}.`]);
	step("done", "Bot", "running and connected");
}
