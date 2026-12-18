import { createHash } from "node:crypto";
import { join, resolve } from "node:path";

/** What Discord takes as an application emoji, and where the icon set lives on disk. */

export const EMOJI_ROOT = resolve(__dirname, "..", "assets", "emoji");
export const EMOJI_SOURCE = join(EMOJI_ROOT, "src");
export const EMOJI_DIST = join(EMOJI_ROOT, "dist");
export const EMOJI_MANIFEST = join(EMOJI_ROOT, "manifest.json");
export const EMOJI_SYNC_STATE = join(EMOJI_ROOT, ".sync");

export const EMOJI_LIMITS = {
	side: 128,
	/** Discord refuses an emoji file over 256 KiB. */
	bytes: 256 * 1024,
	/** An application holds at most 2,000 emojis. */
	perApplication: 2_000,
} as const;

/** Discord's own rule for an emoji's name; the files are named exactly the same. */
export const EMOJI_NAME = /^[a-z0-9_]{2,32}$/;

export interface ManifestEntry {
	readonly name: string;
	readonly file: string;
	readonly animated: boolean;
	/** `tile`, `glyph` or `white`: see src/config/icons.ts. */
	readonly version: "tile" | "glyph" | "white";
	readonly meaning: string;
	readonly colour: string;
	readonly usedBy: readonly string[];
}

export type EmojiKind = "png" | "gif";

/** Reads the type and size a PNG or GIF says it is, or null for anything else. */
export function imageHeader(bytes: Uint8Array): { kind: EmojiKind; width: number; height: number } | null {
	const view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (view.length >= 24 && view.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
		return { kind: "png", width: view.readUInt32BE(16), height: view.readUInt32BE(20) };
	const magic = view.subarray(0, 6).toString("latin1");
	if (view.length >= 10 && (magic === "GIF89a" || magic === "GIF87a"))
		return { kind: "gif", width: view.readUInt16LE(6), height: view.readUInt16LE(8) };
	return null;
}

/** Everything wrong with one upload-ready file, so a build or a sync can refuse it before anything changes. */
export function fileProblems(name: string, animated: boolean, bytes: Uint8Array): string[] {
	const problems: string[] = [];
	if (!EMOJI_NAME.test(name)) problems.push(`${name}: a name must be 2-32 lowercase letters, digits or underscores`);
	if (!name.startsWith("md_")) problems.push(`${name}: every icon's name starts with md_`);
	if (animated !== name.endsWith("_anim")) problems.push(`${name}: only an _anim emoji is animated`);
	if (bytes.byteLength > EMOJI_LIMITS.bytes)
		problems.push(`${name}: ${String(bytes.byteLength)} bytes is over Discord's ${String(EMOJI_LIMITS.bytes)}`);
	const header = imageHeader(bytes);
	if (header === null) problems.push(`${name}: not a PNG or a GIF`);
	else {
		if (header.kind !== (animated ? "gif" : "png")) problems.push(`${name}: expected a ${animated ? "GIF" : "PNG"}`);
		if (header.width > EMOJI_LIMITS.side || header.height > EMOJI_LIMITS.side)
			problems.push(`${name}: ${String(header.width)}×${String(header.height)} is bigger than 128×128`);
	}
	return problems;
}

/** Names used more than once. */
export function duplicateNames(names: readonly string[]): string[] {
	const seen = new Set<string>();
	const twice = new Set<string>();
	for (const name of names) (seen.has(name) ? twice : seen).add(name);
	return [...twice].sort();
}

export function contentHash(bytes: Uint8Array): string {
	return createHash("sha256").update(bytes).digest("hex");
}
