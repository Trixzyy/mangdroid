import { count, main, paint, panel, say, step, Stop } from "./database/console";
import { docker } from "./database/docker";
import { run } from "./database/run";
import { restoredName, withClient } from "./database/server";
import { CONTAINER, DEFAULT_PORT, localAddress, LOGINS, readDatabaseSettings } from "./database/settings";
import { openTo, readShared, readTailnet } from "./database/tailnet";

/** `npm run db:compass`: the address to open the database with from the owner's own computer, over Tailscale. */

async function tailscale(...args: string[]): Promise<string> {
	const ran = await run("tailscale", args);
	if (ran.code === 127) {
		throw new Stop("Tailscale is not installed here", [
			"It is what lets your own computer in, and nobody else's. docs/database.md has the steps.",
		]);
	}
	if (ran.code !== 0) throw new Stop("Tailscale did not answer", ran.stderr.trim().split("\n").slice(-3));
	return ran.stdout;
}

async function compass(): Promise<void> {
	const settings = readDatabaseSettings();
	if (settings === null) throw new Stop("There is no database on this machine yet", ["npm run db:local sets one up."]);
	const editing = process.argv.includes("--edit");
	const login = editing ? "editor" : "viewer";
	const port = Number(settings.MONGO_PORT ?? DEFAULT_PORT);
	const database = settings.MONGO_DATABASE ?? "testify";

	const { stdout: ports } = await docker(["ps", "--filter", `name=^${CONTAINER}$`, "--format", "{{.Ports}}"]);
	if (ports.trim() === "") throw new Stop("The database is not running", ["npm run db:local starts it."]);
	const open = openTo(ports);
	if (open.length > 0) {
		throw new Stop("The database is open to more than this machine", [
			`Docker publishes it on ${open.join(", ")}, so anything on the network can try to sign in.`,
			"Close that first: npm run db:local",
		]);
	}
	await withClient(localAddress(settings, login, "host", database), async (client) => {
		const names = await client.db(database).listCollections({}, { nameOnly: true }).toArray();
		step("done", "Login", `${LOGINS[login].user} works, and sees ${count(names.length)} collections`);
	});

	if (process.argv.includes("--password")) {
		say("");
		say(`The password of ${LOGINS[login].user}, to keep in your password manager:`);
		say(paint.bold(settings[LOGINS[login].key] ?? ""));
		return;
	}

	const { name } = readTailnet(await tailscale("status", "--json"));
	if (name === null) throw new Stop("Tailscale is not connected", ["sudo tailscale up"]);
	step("done", "Tailscale", name);

	const shared = readShared(await tailscale("serve", "status", "--json"), port);
	if (shared.toEverybody) {
		throw new Stop("The database is open to the whole internet", [
			"Tailscale Funnel is on for its port. Turn it off now:",
			`  sudo tailscale funnel --tcp=${String(shared.port)} off`,
			"Then change the passwords: docs/database.md says how.",
		]);
	}
	if (shared.port === null) {
		panel(
			"One more step",
			[
				"Share it with your own devices, and only those. Run this once, and it stays on after a restart:",
				`  ${paint.bold(`sudo tailscale serve --bg --tcp=${String(port)} tcp://localhost:${String(port)}`)}`,
				"",
				"Then run this again for the address.",
			],
			"warning",
		);
		return;
	}
	step("done", "Shared", "with your own tailnet and nobody else");

	const address = `mongodb://${LOGINS[login].user}@${name}:${String(shared.port)}/${encodeURIComponent(database)}?authSource=admin&directConnection=true`;
	say("");
	// On a line of its own and outside a box, so that it copies in one piece.
	say(paint.bold(address));
	panel(
		editing ? "This login can change things" : "This login can only look",
		[
			"In Compass: Add new connection, paste that, open Advanced Connection Options, then Authentication,",
			"and type the password there. To see the password:",
			`  npm run db:compass -- ${editing ? "--edit " : ""}--password`,
			"",
			editing
				? "The bot does not check what you type here, and there is no undo. Back up first: npm run db:backup"
				: `To change something, use npm run db:compass -- --edit. A restored backup shows up as ${restoredName(database)}.`,
		],
		editing ? "warning" : "success",
	);
}

main(compass);
