import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { settingIn } from "../../../scripts/database/address";
import { envFor, pm2Processes, type RunningBot, runsTheBot, serviceIn } from "../../../scripts/database/bot";
import { rcloneTarget } from "../../../scripts/database/copyAway";
import { onlyOne } from "../../../scripts/database/lock";
import { isLocal, localAddress } from "../../../scripts/database/settings";
import { openTo, readShared, readTailnet } from "../../../scripts/database/tailnet";
import { dumpedCounts, restoredCount } from "../../../scripts/database/tools";

const bot = (how: RunningBot["how"], composeFiles: string[] = []): RunningBot => ({
	how,
	composeFiles,
	running: true,
	called: "",
	stop: () => Promise.resolve(),
	start: () => Promise.resolve(),
});

const LOCAL = "mongodb://mangdroid-bot:pw@mangdroid-mongo:27017/mango";

describe("finding the bot", () => {
	it("knows it built and from source, and not a script that only mentions it", () => {
		expect(runsTheBot("node --enable-source-maps dist/index.js")).toBe(true);
		expect(runsTheBot("/usr/bin/node /root/mangdroid/dist/index.js")).toBe(true);
		expect(runsTheBot("node node_modules/tsx/dist/cli.mjs watch src/index.ts")).toBe(true);
		expect(runsTheBot("node scripts/moveDatabase.ts")).toBe(false);
	});

	it("knows its service, and does not take the login session for one", () => {
		expect(serviceIn("0::/system.slice/mangdroid.service\n")).toBe("mangdroid.service");
		expect(serviceIn("0::/user.slice/user-1000.slice/session-3.scope\n")).toBeNull();
		expect(serviceIn("0::/user.slice/user-1000.slice/user@1000.service\n")).toBeNull();
	});
});

describe("reading pm2's list", () => {
	const list = '[{"pid":7,"name":"mangdroid","pm_id":0,"pm2_env":{"pm_cwd":"/root/bot/mangdroid"}}]';

	it("finds the bot behind the notices pm2 prints first", () => {
		const outOfDate = "\n\u001b[31m\u001b[1m>>>> In-memory PM2 is out-of-date, do:\u001b[22m\u001b[39m\n\n";
		for (const notice of ["", "[PM2] Spawning PM2 daemon\n", outOfDate]) {
			expect(pm2Processes(notice + list)).toMatchObject([{ pid: 7, name: "mangdroid", pm_id: 0 }]);
		}
	});

	it("finds nothing in an empty list", () => {
		expect(pm2Processes("[PM2] PM2 Successfully daemonized\n[]")).toEqual([]);
	});
});

describe("the .env after a move", () => {
	it("changes only the address for a bot outside Docker", () => {
		expect(envFor("A=1\nMONGODB_URI=old\n", LOCAL, bot("systemd"), true)).toBe(`A=1\nMONGODB_URI=${LOCAL}\n`);
	});

	/** Otherwise the next plain `docker compose up -d` would take the bot off the database's network. */
	it("adds the file that lets a bot in Docker reach it, to the ones it already used", () => {
		const text = envFor("", LOCAL, bot("docker", ["docker-compose.yml", "docker-compose.image.yml"]), true);
		expect(settingIn(text, "COMPOSE_FILE")?.split(/[:;]/)).toEqual([
			"docker-compose.yml",
			"docker-compose.image.yml",
			"docker-compose.local-db.yml",
		]);
	});

	it("takes that file out again on the way back", () => {
		const there = envFor("", LOCAL, bot("docker", ["docker-compose.yml"]), true);
		const back = envFor(there, "mongodb+srv://a/b", bot("docker", ["docker-compose.yml"]), false);
		expect(settingIn(back, "COMPOSE_FILE")).toBe("docker-compose.yml");
	});
});

describe("the database on this machine", () => {
	const settings = { MONGO_PORT: "27018", MONGO_DATABASE: "mango", MONGO_BOT_PASSWORD: "pw" };

	it("is known by the address the bot uses, in Docker or not", () => {
		expect(isLocal(localAddress(settings, "bot", "host"), settings)).toBe(true);
		expect(isLocal(localAddress(settings, "bot", "container"), settings)).toBe(true);
		expect(isLocal("mongodb://a:b@127.0.0.1:27017/mango", settings)).toBe(false);
		expect(isLocal(localAddress(settings, "bot"), null)).toBe(false);
	});
});

describe("what the MongoDB tools say", () => {
	it("reads how many records each collection had, whatever its name", () => {
		const said =
			"2026-12-24T15:49:31.4+0000\tdone dumping mango.economies (200 documents)\n" +
			"2026-12-24T15:49:31.5+0000\tdone dumping mango.odd types (1 document)\n";
		expect(dumpedCounts(said)).toEqual({ economies: 200, "odd types": 1 });
	});

	it("reads how the writing ended, and knows when it did not say", () => {
		expect(restoredCount("12 document(s) restored successfully. 3 document(s) failed to restore.")).toEqual({
			restored: 12,
			failed: 3,
		});
		expect(restoredCount("error connecting")).toBeNull();
	});
});

describe("who can reach the database", () => {
	const serve = { TCP: { "27017": { TCPForward: "localhost:27017" }, "443": { HTTPS: true } } };

	it("reads this machine's name, and that it is not connected", () => {
		expect(readTailnet('{"BackendState":"Running","Self":{"DNSName":"pi.tail1.ts.net."}}').name).toBe(
			"pi.tail1.ts.net",
		);
		expect(readTailnet('{"BackendState":"Stopped","Self":{"DNSName":"pi.tail1.ts.net."}}').name).toBeNull();
	});

	it("finds the shared port, and nothing when none is shared", () => {
		expect(readShared(JSON.stringify(serve), 27017)).toEqual({ port: 27017, toEverybody: false });
		expect(readShared("{}", 27017).port).toBeNull();
		expect(readShared(JSON.stringify(serve), 27018).port).toBeNull();
	});

	it("notices Funnel on the database's port, and not on another", () => {
		const funnel = (port: string) =>
			JSON.stringify({
				TCP: { "8443": { TCPForward: "127.0.0.1:27017" } },
				AllowFunnel: { [`pi.tail1.ts.net:${port}`]: true },
			});
		expect(readShared(funnel("8443"), 27017).toEverybody).toBe(true);
		expect(readShared(funnel("443"), 27017).toEverybody).toBe(false);
	});

	it("notices a port Docker opened to the network", () => {
		expect(openTo("127.0.0.1:27017->27017/tcp")).toEqual([]);
		expect(openTo("0.0.0.0:27017->27017/tcp, [::]:27017->27017/tcp")).toEqual(["0.0.0.0", "[::]"]);
	});
});

it("takes an rclone place only when it names a remote", () => {
	expect(rcloneTarget("rclone:drive:mangdroid/")).toBe("drive:mangdroid");
	expect(rcloneTarget("rclone:--config=x:y")).toBeNull();
	expect(rcloneTarget("/mnt/usb")).toBeNull();
});

describe("one database command at a time", () => {
	it("refuses a second while the first runs, and lets the next one in after it", async () => {
		const folder = mkdtempSync(join(tmpdir(), "lock-"));
		// The process that started this one is certainly still there.
		writeFileSync(join(folder, ".running"), String(process.ppid));
		await expect(onlyOne(() => Promise.resolve(1), folder)).rejects.toThrow("Another database command is running");
	});

	it("takes over from one that was cut off, and leaves nothing behind when it fails", async () => {
		const folder = mkdtempSync(join(tmpdir(), "lock-"));
		writeFileSync(join(folder, ".running"), "99999999");
		await expect(onlyOne(() => Promise.reject(new Error("no")), folder)).rejects.toThrow("no");
		expect(await onlyOne(() => Promise.resolve(2), folder)).toBe(2);
	});
});
