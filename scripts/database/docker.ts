import { join } from "node:path";
import { has, run, type Ran, type RunOptions } from "./run";
import { DATABASE_FILE } from "./settings";
import { repoRoot } from "@core/paths";

/** Compose learned `!reset`, which the bot's own files use, in this version. */
const COMPOSE_MINIMUM = [2, 24] as const;

export function docker(args: readonly string[], options: RunOptions = {}): Promise<Ran> {
	return run("docker", args, { cwd: repoRoot(), apart: true, ...options });
}

export function databaseCompose(args: readonly string[], options: RunOptions = {}): Promise<Ran> {
	const root = repoRoot();
	const files = ["-f", join(root, "docker-compose.database.yml"), "--env-file", join(root, DATABASE_FILE)];
	return docker(["compose", ...files, ...args], options);
}

export function composeTooOld(version: string): boolean {
	const [major = 0, minor = 0] = version.replace(/^v/, "").split(".").map(Number);
	return major < COMPOSE_MINIMUM[0] || (major === COMPOSE_MINIMUM[0] && minor < COMPOSE_MINIMUM[1]);
}

/** What stops Docker being used here, in words for the person at the keyboard, or null. */
export async function dockerProblem(): Promise<string[] | null> {
	if (!(await has("docker"))) {
		return [
			"Docker is not installed. MongoDB publishes nothing else that runs on a Raspberry Pi.",
			"",
			"On Raspberry Pi OS, Debian or Ubuntu:",
			"  curl -fsSL https://get.docker.com | sudo sh",
			"  sudo usermod -aG docker $USER",
			"Then sign out, sign in again and run this once more.",
		];
	}

	const server = await docker(["version", "--format", "{{.Server.Version}}"]);
	if (server.code !== 0) {
		return /permission denied/i.test(server.stderr)
			? [
					"This account may not use Docker yet.",
					"",
					"  sudo usermod -aG docker $USER",
					"Then sign out, sign in again and run this once more.",
				]
			: ["Docker is installed but not running.", "", "  sudo systemctl enable --now docker"];
	}

	const compose = await docker(["compose", "version", "--short"]);
	if (compose.code !== 0 || composeTooOld(compose.stdout.trim())) {
		return [
			`Docker Compose ${COMPOSE_MINIMUM.join(".")} or newer is needed.`,
			"",
			"  sudo apt-get update && sudo apt-get install docker-compose-plugin",
		];
	}
	return null;
}

export interface DockerMachine {
	kernel: string;
	architecture: string;
	memoryBytes: number;
	dataRoot: string;
	limitsMemory: boolean;
}

/** Asked of Docker, not of this computer: on macOS and Windows it runs in a Linux machine of its own. */
export async function dockerMachine(): Promise<DockerMachine> {
	const { stdout } = await docker(["info", "--format", "{{json .}}"]);
	const info = JSON.parse(stdout) as {
		KernelVersion: string;
		Architecture: string;
		MemTotal: number;
		DockerRootDir: string;
		MemoryLimit: boolean;
	};
	return {
		kernel: info.KernelVersion,
		architecture: info.Architecture,
		memoryBytes: info.MemTotal,
		dataRoot: info.DockerRootDir,
		limitsMemory: info.MemoryLimit,
	};
}
