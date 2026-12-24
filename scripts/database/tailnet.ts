/** What Tailscale says about this machine and what it shares, read from the JSON its own commands print. */

export interface Tailnet {
	/** This machine's name on the tailnet, or null while it is not signed in and connected. */
	name: string | null;
}

export function readTailnet(json: string): Tailnet {
	const status = JSON.parse(json) as { BackendState?: string; Self?: { DNSName?: string; TailscaleIPs?: string[] } };
	if (status.BackendState !== "Running") return { name: null };
	const name = (status.Self?.DNSName ?? "").replace(/\.$/, "");
	return { name: name === "" ? (status.Self?.TailscaleIPs?.[0] ?? null) : name };
}

interface ServeConfig {
	TCP?: Record<string, { TCPForward?: string }>;
	AllowFunnel?: Record<string, boolean>;
	Foreground?: Record<string, ServeConfig>;
}

export interface Shared {
	/** The port on the tailnet that leads to the database, or null when nothing does. */
	port: number | null;
	/** Whether that port is open to the whole internet, which it must never be. */
	toEverybody: boolean;
}

export function readShared(json: string, databasePort: number): Shared {
	const top = (json.trim() === "" ? {} : JSON.parse(json)) as ServeConfig;
	const configs = [top, ...Object.values(top.Foreground ?? {})];
	for (const { TCP, AllowFunnel } of configs) {
		for (const [port, { TCPForward }] of Object.entries(TCP ?? {})) {
			if (TCPForward?.endsWith(`:${String(databasePort)}`) !== true) continue;
			const open = Object.entries(AllowFunnel ?? {}).some(([host, on]) => on && host.endsWith(`:${port}`));
			return { port: Number(port), toEverybody: open };
		}
	}
	return { port: null, toEverybody: false };
}

/** The addresses among Docker's published ports that other machines could reach. */
export function openTo(ports: string): string[] {
	return [...ports.matchAll(/(\[?[\d.:a-f]+\]?):(\d+)->27017\/tcp/g)]
		.map((match) => match[1] ?? "")
		.filter((address) => address !== "127.0.0.1" && address !== "[::1]");
}
