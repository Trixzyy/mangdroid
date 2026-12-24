import { parse } from "dotenv";

/** Reading, changing and hiding MongoDB addresses. Nothing here prints one, and nothing passes one to a program. */

export interface Address {
	srv: boolean;
	/** As written, still percent-encoded, or null for a server with no login. */
	login: string | null;
	hosts: string;
	/** The database named in the address, or "test", which is what MongoDB uses when none is. */
	database: string;
	namesDatabase: boolean;
	options: URLSearchParams;
}

export function readAddress(uri: string): Address | null {
	const scheme = /^mongodb(\+srv)?:\/\//.exec(uri);
	if (scheme === null) return null;

	const rest = uri.slice(scheme[0].length);
	// Up to the last `@`, since a password nobody percent-encoded can hold one of its own.
	const at = rest.lastIndexOf("@");
	const match = /^([^/?]+)(?:\/([^?]*))?(?:\?(.*))?$/.exec(rest.slice(at + 1));
	if (match === null) return null;

	const database = decodeURIComponent(match[2] ?? "");
	return {
		srv: scheme[1] !== undefined,
		login: at === -1 ? null : rest.slice(0, at),
		hosts: match[1] ?? "",
		database: database === "" ? "test" : database,
		namesDatabase: database !== "",
		options: new URLSearchParams(match[3] ?? ""),
	};
}

export function writeAddress(address: Address): string {
	const options = address.options.toString();
	const login = address.login === null ? "" : `${address.login}@`;
	return `mongodb${address.srv ? "+srv" : ""}://${login}${address.hosts}/${encodeURIComponent(address.database)}${options === "" ? "" : `?${options}`}`;
}

/** The same server and login, on another database. */
export function onDatabase(uri: string, database: string): string {
	const address = readAddress(uri);
	if (address === null) throw new Error("That is not a MongoDB address.");

	// A login is looked up in the database the address names, so naming another would refuse a password that is right.
	// An Atlas (`+srv`) address says where to look in its DNS record instead.
	if (address.login !== null && !address.srv && !address.options.has("authSource")) {
		address.options.set("authSource", address.namesDatabase ? address.database : "admin");
	}
	return writeAddress({ ...address, database, namesDatabase: true });
}

/** The server and the database, never the login, for a person to recognise. */
export function placeOf(uri: string): string {
	const address = readAddress(uri);
	return address === null
		? "an address that cannot be read"
		: `${address.hosts.split(",")[0] ?? ""} · ${address.database}`;
}

/** Every form a password or a whole address could turn up in, blanked out of text a program printed. */
export function withoutSecrets(text: string, uris: readonly string[]): string {
	const secrets = uris.flatMap((uri) => {
		const login = readAddress(uri)?.login ?? null;
		const password = login?.slice(login.indexOf(":") + 1) ?? "";
		return [uri, login ?? "", password, decoded(password)];
	});
	return secrets
		.filter((secret) => secret.length > 3)
		.sort((a, b) => b.length - a.length)
		.reduce((said, secret) => said.replaceAll(secret, "[hidden]"), text)
		.replace(/mongodb(?:\+srv)?:\/\/\S+/g, "[hidden]");
}

function decoded(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

const LINE = (key: string): RegExp => new RegExp(`^[ \\t]*(?:export[ \\t]+)?${key}[ \\t]*=.*$`, "gm");

/** One setting of a `.env` file changed, with every other line and comment as it was. Null takes the setting out. */
export function withSetting(text: string, key: string, value: string | null): string {
	const lines = [...text.matchAll(LINE(key))];
	const last = lines.at(-1);

	if (last === undefined) {
		if (value === null) return text;
		return `${text}${text === "" || text.endsWith("\n") ? "" : "\n"}${key}=${value}\n`;
	}
	// The last one is the one that counts, so any before it are left alone.
	const end = last.index + last[0].length;
	if (value === null) return text.slice(0, last.index) + text.slice(end).replace(/^\r?\n/, "");
	return `${text.slice(0, last.index)}${key}=${value}${text.slice(end)}`;
}

export function settingIn(text: string, key: string): string | null {
	const value = parse(text)[key]?.trim() ?? "";
	return value === "" ? null : value;
}
