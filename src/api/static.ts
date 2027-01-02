import { existsSync, readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, dirname, extname, join, posix, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { type Context, type Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { signedInOwner } from "@api/middleware/session";
import { TimedCache } from "@lib/infra";
import { type LinkPreview, withPreview } from "@lib/site";
import { SCREEN_ROUTES } from "@testify/shared";

const TYPES: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".txt": "text/plain; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".jpg": "image/jpeg",
	".webp": "image/webp",
	".ico": "image/x-icon",
	".webmanifest": "application/manifest+json; charset=utf-8",
	".woff2": "font/woff2",
};

/** The types gzip shrinks; a picture or a font is compressed already. */
const SHRINKS = /^(?:text\/|application\/(?!octet-stream)|image\/svg)/;

/** Drawn for anybody, so none is in the list of dashboard screens. */
const SITE_PAGES = ["", "docs", "privacy", "sign-in", "source-code", "status", "terms"];

const gzipped = promisify(gzip);

/** Marks the answer as gzip when the caller takes it, as every browser does, and says so to a cache in between. */
function asGzip(context: Context<ApiBindings>): boolean {
	context.header("Vary", "Accept-Encoding", { append: true });
	if (context.req.header("Accept-Encoding")?.includes("gzip") !== true) return false;
	context.header("Content-Encoding", "gzip");
	return true;
}

async function sendPage(context: Context<ApiBindings>, html: string, status: 200 | 404 = 200): Promise<Response> {
	if (!asGzip(context)) return context.html(html, status);
	context.header("Content-Type", TYPES[".html"]);
	return context.body(new Uint8Array(await gzipped(html)), status);
}

/** Two levels above `__dirname` in both `src/api` and `dist/api`, never the working directory. */
export function dashboardRoot(): string {
	return resolve(__dirname, "..", "..", "dashboard", "dist");
}

export function dashboardBuilt(root = dashboardRoot()): boolean {
	return existsSync(join(root, "index.html"));
}

/** Every file in the build by its exact path, with `/` between folders whatever the platform. */
function builtFiles(root: string): Set<string> {
	return new Set(
		readdirSync(root, { recursive: true, withFileTypes: true })
			.filter((entry) => entry.isFile())
			.map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/")),
	);
}

/**
 * Only a path naming a built file exactly, so nothing outside the build is reachable and no name a filesystem folds
 * together — another case, a trailing dot, a stream — slips a file past the owner and source map checks.
 */
export function resolveAsset(root: string, pathname: string, files = builtFiles(root)): string | null {
	const decoded = safeDecode(pathname);
	if (decoded === null) return null;

	const wanted = posix.normalize(decoded).replace(/^\/+/, "");
	return files.has(wanted) && extname(wanted) !== "" ? join(root, ...wanted.split("/")) : null;
}

function safeDecode(pathname: string): string | null {
	try {
		return decodeURIComponent(pathname);
	} catch {
		return null;
	}
}

/**
 * The owner console's chunk, which Vite names after the lazily imported `OwnerPage`; checked on the resolved file, so
 * no spelling of the address reaches it.
 */
function isOwnerChunk(root: string, asset: string): boolean {
	return relative(root, dirname(asset)) === "assets" && /^OwnerPage-[\w-]+\.(?:js|css)$/.test(basename(asset));
}

/** A preview that cannot be read costs the link its card, never the page. */
async function previewed(
	index: string,
	path: string,
	preview: ((path: string) => Promise<LinkPreview>) | undefined,
): Promise<string> {
	if (preview === undefined) return index;
	try {
		return withPreview(index, await preview(path));
	} catch {
		return index;
	}
}

/** The same for every missing file and every refused one, and never stored, so no cache hands a refusal to the owner. */
function missing(context: Context<ApiBindings>): Response | Promise<Response> {
	context.header("Cache-Control", "private, no-store");
	context.header("Vary", "Cookie");
	return context.notFound();
}

const firstPart = (path: string): string => path.split("/")[1] ?? "";

/** The first part of every address the app draws; a website page has no screen of its own in the list. */
const APP_PAGES = new Set([...SCREEN_ROUTES.map(firstPart), ...SITE_PAGES]);

export function serveDashboard(
	app: Hono<ApiBindings>,
	root = dashboardRoot(),
	preview?: (path: string) => Promise<LinkPreview>,
): void {
	if (!dashboardBuilt(root)) return;

	const index = readFileSync(join(root, "index.html"), "utf8");
	const files = builtFiles(root);
	// Each file is squeezed once, when it is first asked for: the build does not change while the bot runs.
	const squeezed = new TimedCache<Buffer>(Number.POSITIVE_INFINITY);

	app.get("*", async (context) => {
		if (context.req.path.startsWith("/api/")) return context.notFound();

		const asset = resolveAsset(root, context.req.path, files);

		// The build's page before the server has filled it in: no name, no preview, and stored for a day.
		if (asset === join(root, "index.html")) return context.redirect("/", 301);

		// A source map rebuilds the code it describes, so one left in a build is never handed out, however it is spelt.
		if (asset !== null && extname(asset) === ".map") return missing(context);

		// Answered like any missing file, so somebody else learns neither that it exists nor what the console holds.
		if (asset !== null && isOwnerChunk(root, asset)) {
			if (!(await signedInOwner(context))) return missing(context);
			// Private and never stored, or a cache in front of the bot could hand the owner's copy to anybody.
			context.header("Cache-Control", "private, no-store");
			context.header("Vary", "Cookie");
			context.header("Content-Type", TYPES[extname(asset)] ?? "application/octet-stream");
			return context.body(new Uint8Array(await readFile(asset)));
		}

		if (asset !== null) {
			// Only Vite's hashed names can be cached for a year; an icon keeps its name when its picture changes.
			context.header(
				"Cache-Control",
				context.req.path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "public, max-age=86400",
			);
			const type = TYPES[extname(asset)] ?? "application/octet-stream";
			context.header("Content-Type", type);

			const body =
				SHRINKS.test(type) && asGzip(context)
					? await squeezed.get(asset, async () => gzipped(await readFile(asset)))
					: await readFile(asset);
			return context.body(new Uint8Array(body));
		}

		// A missing file is a 404: answering `/favicon.ico` with the page hands a home-screen icon an HTML document. The
		// source browser's addresses are the repository's own paths, so a `.ts` under it is a page rather than an asset.
		// `extname` finds nothing in `/.env` or `/.git/config`, so a dot file or folder is looked for by itself.
		const isFile = context.req.path.includes("/.") || extname(context.req.path) !== "";
		if (isFile && !context.req.path.startsWith("/source-code/")) return missing(context);

		context.header("Cache-Control", "no-cache");
		// The app draws its own not-found here, and a search engine is told the address is not a page.
		const status = APP_PAGES.has(firstPart(context.req.path)) ? 200 : 404;
		return sendPage(context, await previewed(index, context.req.path, preview), status);
	});
}
