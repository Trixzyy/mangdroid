import { type Server } from "node:http";
import { serve } from "@hono/node-server";
import { Hono, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { type ApiBindings, readerOf } from "@api/context";
import { ApiProblem, asProblem, badRequest, notFound, problemBody, UpstreamProblem } from "@api/errors";
import { refuseBlacklisted } from "@api/middleware/blacklist";
import { verifyCsrf } from "@api/middleware/csrf";
import { refuseSwitchedOff } from "@api/middleware/features";
import { refuseUnknownHost } from "@api/middleware/host";
import { RateLimiter, rateLimit } from "@api/middleware/rateLimit";
import { securityHeaders } from "@api/middleware/security";
import { loadSession } from "@api/middleware/session";
import { oauthConfigFrom } from "@api/oauth";
import { account } from "@api/routes/account";
import { analytics } from "@api/routes/analytics";
import { appeals } from "@api/routes/appeals";
import { applications } from "@api/routes/applications";
import { apply } from "@api/routes/apply";
import { auth } from "@api/routes/auth";
import { bot } from "@api/routes/bot";
import { commands } from "@api/routes/commands";
import { control } from "@api/routes/control";
import { guilds } from "@api/routes/guilds";
import { health } from "@api/routes/health";
import { notices } from "@api/routes/notices";
import { owner } from "@api/routes/owner";
import { screens } from "@api/routes/screens";
import { siteRoutes } from "@api/routes/site";
import { status } from "@api/routes/status";
import { supportArticles, supportQuestions } from "@api/routes/support";
import { transcripts } from "@api/routes/transcripts";
import { dashboardRoot, serveDashboard } from "@api/static";
import { MINUTE_MS, SECOND_MS } from "@config/constants";
import { type Env } from "@config/env";
import { instanceConfig } from "@config/instance";
import { type TestifyClient } from "@core/client";
import { reportDatabaseTrouble } from "@core/databaseDown";
import { toError } from "@core/errors";
import { botVersion, siteUrl } from "@lib/bot";
import { GitHubReader, readLinkPreview } from "@lib/site";
import { APPEAL_LIMITS, APPLICATION_LIMITS } from "@testify/shared";

/** Config patches, not uploads. Anything larger than this is a mistake or an attempt. */
const MAX_BODY_BYTES = 128 * 1024;

/** A scenario picture is the one body larger than a settings change, and only its own route takes one. */
const MAX_PICTURE_BYTES = APPLICATION_LIMITS.imageMaxBytes + 1024;

const PICTURE_UPLOAD = /^\/api\/guilds\/\d{17,20}\/applications\/images\/?$/;

/** Each picture is up to two megabytes, so one person cannot fill a server's quota in a burst. */
const UPLOAD_LIMIT = { limit: APPLICATION_LIMITS.uploadsPerMinute, windowMs: 60_000 };

/** Saving a draft and sending an application, counted apart from reading the form. */
const APPLY_LIMIT = { limit: APPLICATION_LIMITS.writesPerMinute, windowMs: 60_000 };

/** Generous for a person clicking around, and nowhere near enough to scrape with. */
const GENERAL_LIMIT = { limit: 300, windowMs: 60_000 };

/** Tighter, and counted separately so a spent sign-in allowance does not also block reading a page. */
const SIGN_IN_LIMIT = { limit: 20, windowMs: 60_000 };

const SIGN_IN_PAGES: ReadonlySet<string> = new Set(["/api/auth/login", "/api/auth/callback"]);

/** A question may cost the owner a model call, so it is counted apart and far tighter than reading a page. */
const SUPPORT_LIMIT = { limit: 10, windowMs: 60_000 };

/** Deleting somebody's data touches every collection, so it is counted apart from everything else. */
const ERASE_LIMIT = { limit: 3, windowMs: 60_000 };

/** Each appeal is a post in a staff channel, so one person cannot send a stream of them. */
const APPEAL_LIMIT = { limit: APPEAL_LIMITS.perMinute, windowMs: 60_000 };

/** A file not already held is fetched from GitHub, so one visitor cannot spend the hour's budget for everybody. */
const SOURCE_LIMIT = { limit: 10, windowMs: 60_000 };

/** Opening a transcript; its images take the general limit, since one page can show two hundred. */
const TRANSCRIPT_LIMIT = { limit: 30, windowMs: 60_000 };

/** One address can be a household, an office or a school, so its ceiling is a multiple of one person's. */
const ADDRESS_MULTIPLIER = 6;

function limiterPair(window: { limit: number; windowMs: number }): {
	perCaller: RateLimiter;
	perAddress: RateLimiter;
} {
	return {
		perCaller: new RateLimiter(window),
		perAddress: new RateLimiter({ ...window, limit: window.limit * ADDRESS_MULTIPLIER }),
	};
}

/**
 * The website's and the dashboard's HTTP API, inside the bot process so it reads the live cache; every route runs
 * behind an error boundary.
 */
export function createApi(client: TestifyClient, env: Env): Hono<ApiBindings> {
	const app = new Hono<ApiBindings>();
	const general = limiterPair(GENERAL_LIMIT);
	const signIn = limiterPair(SIGN_IN_LIMIT);
	const asking = limiterPair(SUPPORT_LIMIT);
	const erasing = limiterPair(ERASE_LIMIT);
	const appealing = limiterPair(APPEAL_LIMIT);
	const reading = limiterPair(SOURCE_LIMIT);
	const transcriptReading = limiterPair(TRANSCRIPT_LIMIT);
	const uploading = limiterPair(UPLOAD_LIMIT);
	const applying = limiterPair(APPLY_LIMIT);
	const oauth = oauthConfigFrom(env);
	const github = new GitHubReader({
		repository: instanceConfig().repository,
		version: botVersion(),
		token: env.SITE_GITHUB_TOKEN,
		logger: client.logger,
	});

	app.use("*", async (context, next) => {
		context.set("client", client);
		context.set("env", env);
		context.set("oauth", oauth);
		await next();
	});

	app.use("*", securityHeaders(env));
	app.use("*", refuseUnknownHost(env));
	app.use("*", rateLimit(general, { name: "general", trustProxy: env.DASHBOARD_TRUST_PROXY }));
	const tooLarge = () => raise(badRequest("That request is too large."));
	const settingsBody = bodyLimit({ maxSize: MAX_BODY_BYTES, onError: tooLarge });
	const pictureBody = bodyLimit({ maxSize: MAX_PICTURE_BYTES, onError: tooLarge });
	const sizedBody: MiddlewareHandler<ApiBindings> = async (context, next) =>
		context.req.method === "POST" && PICTURE_UPLOAD.test(context.req.path)
			? pictureBody(context, next)
			: settingsBody(context, next);
	app.use("*", sizedBody);
	// The one flow an unauthenticated caller can reach that costs a Discord round trip.
	app.use("/api/auth/login", rateLimit(signIn, { name: "sign-in", trustProxy: env.DASHBOARD_TRUST_PROXY }));
	app.use("/api/auth/callback", rateLimit(signIn, { name: "sign-in", trustProxy: env.DASHBOARD_TRUST_PROXY }));
	app.use("/api/support/ask", rateLimit(asking, { name: "support", trustProxy: env.DASHBOARD_TRUST_PROXY }));
	app.use("/api/auth/erase", rateLimit(erasing, { name: "erase", trustProxy: env.DASHBOARD_TRUST_PROXY }));
	app.use("/api/site/file", rateLimit(reading, { name: "source", trustProxy: env.DASHBOARD_TRUST_PROXY }));
	// Sending an appeal posts to a staff channel; reading the list does not, so only the send takes this limit.
	if (env.DASHBOARD_ENABLED) {
		app.on("POST", "/api/appeals/*", rateLimit(appealing, { name: "appeal", trustProxy: env.DASHBOARD_TRUST_PROXY }));
	}
	if (env.DASHBOARD_ENABLED) {
		const trust = { trustProxy: env.DASHBOARD_TRUST_PROXY };
		app.on("POST", "/api/guilds/:guildId/applications/images", rateLimit(uploading, { name: "upload", ...trust }));
		app.on(["PUT", "POST"], "/api/apply/*", rateLimit(applying, { name: "apply", ...trust }));
	}
	const hostsTranscripts = env.DASHBOARD_ENABLED && !client.featuresOff.has("tickets");
	if (hostsTranscripts) {
		const limit = rateLimit(transcriptReading, { name: "transcript", trustProxy: env.DASHBOARD_TRUST_PROXY });
		app.use("/t/:token", limit);
		app.use("/t/r/:id", limit);
		app.use("/t/*", loadSession);
	}
	// Public, so before the session: somebody signed in can still open them while the database is away.
	app.use("/api/*", refuseSwitchedOff);
	app.route("/api/health", health);
	app.route("/api/bot", bot);
	app.route("/api/site", siteRoutes(github));
	app.route("/api/support", supportArticles);
	app.route("/api/status", status);
	// Before `verifyCsrf`, which compares against the session's stored secret when there is one.
	app.use("/api/*", loadSession);
	app.use("*", verifyCsrf);
	app.use("/api/*", refuseBlacklisted);

	app.onError((error, context) => {
		const problem = asProblem(error, context.get("guild"), readerOf(context));

		if (problem instanceof UpstreamProblem) {
			client.logger.warn(
				{
					service: problem.service,
					status: problem.upstreamStatus,
					path: context.req.path,
					method: context.req.method,
				},
				problem.advice === null
					? `[API] ${problem.service} did not answer a request. The page offers a retry; nothing in the bot failed.`
					: `[API] ${problem.service} refused a request. ${problem.advice}`,
			);
		} else if (
			!(error instanceof ApiProblem) &&
			problem.status >= 500 &&
			!reportDatabaseTrouble(client.logger, "API", error)
		) {
			client.logger.error(
				{ err: toError(error), path: context.req.path, method: context.req.method },
				"[API_ERROR] A dashboard request failed",
			);
		} else {
			client.logger.debug(
				{
					code: problem.code,
					path: context.req.path,
					method: context.req.method,
					// The field and the rule it broke, never the value — `code: "invalid"` alone says nothing.
					...(problem.issues.length > 0 ? { issues: problem.issues.map((i) => `${i.path} ${i.message}`) } : {}),
				},
				"[API] A dashboard request was refused",
			);
		}

		for (const [name, value] of Object.entries(problem.headers)) context.header(name, value);
		// The browser itself is on these, so a refusal goes to the page that offers another try, never to raw JSON.
		if (SIGN_IN_PAGES.has(context.req.path)) return context.redirect("/sign-in?error=failed", 302);
		return context.json(problemBody(problem), problem.status);
	});

	app.notFound((context) => context.json(problemBody(notFound()), 404));

	// Without the dashboard these do not exist at all, rather than answering every request with a refusal.
	if (env.DASHBOARD_ENABLED) {
		app.route("/api/auth", auth);
		app.route("/api/account", account);
		app.route("/api/appeals", appeals);
		app.route("/api/apply", apply);
		app.route("/api/applications", applications);
		app.route("/api/commands", commands);
		app.route("/api/guilds", guilds);
		app.route("/api/owner", owner);
		app.route("/api/analytics", analytics);
		app.route("/api/screens", screens);
		app.route("/api/notices", notices);
		app.route("/api/support", supportQuestions);
		app.route("/api/control", control);
	}
	// Outside `/api`, so the dashboard's scripts never load beside it; off with the dashboard or the tickets feature.
	if (hostsTranscripts) app.route("/t", transcripts);

	return app;
}

/** `bodyLimit` wants a response from `onError`, and throwing from inside it is what reaches the boundary. */
function raise(problem: ApiProblem): never {
	throw problem;
}

export function listenAdvice(error: NodeJS.ErrnoException, port: number): string {
	if (error.code === "EADDRINUSE") {
		return `[WEBSITE_ERROR] Port ${String(port)} is already in use. Stop whatever is on it, set DASHBOARD_PORT to a free port, or set SITE_ENABLED=false if you want no website. The bot is running without it.`;
	}
	if (error.code === "EACCES") {
		return `[WEBSITE_ERROR] Port ${String(port)} needs elevated privileges. Use a port above 1024. The bot is running without the website.`;
	}

	return "[WEBSITE_ERROR] The website could not start listening. The bot is running without it.";
}

const LISTEN_RETRIES = 5;
const LISTEN_RETRY_MS = 3_000;

/** Long enough for the largest picture an application takes on a slow phone, and for nothing larger. */
const REQUEST_TIMEOUT_MS = 2 * MINUTE_MS;

/** How long a client may take over its request headers before the socket is closed. */
const HEADERS_TIMEOUT_MS = 20 * SECOND_MS;

/**
 * Behind a TLS-terminating proxy the socket address is the proxy's, so without trusting it the per-address rate limit
 * sees one address for the whole internet and counts every visitor as the same caller.
 */
function warnIfProxyUntrusted(client: TestifyClient, env: Env): void {
	if (!env.DASHBOARD_TRUST_PROXY && env.NODE_ENV === "production" && env.DASHBOARD_BASE_URL?.startsWith("https://")) {
		client.logger.warn(
			"[WEBSITE] DASHBOARD_TRUST_PROXY is off while the dashboard is served over HTTPS, so it sits behind a proxy whose address the per-address rate limit will see instead of each visitor's. Set DASHBOARD_TRUST_PROXY=true.",
		);
	}
}

/** Only a port somebody else still holds is worth waiting for; a missing permission will never arrive. */
export function worthRetrying(error: NodeJS.ErrnoException): boolean {
	return error.code === "EADDRINUSE" || error.code === "EAGAIN";
}

interface RunningApi {
	/** Resolves with the port actually bound, which is only the configured one when it was not 0. */
	ready: Promise<number>;
	close(): Promise<void>;
}

interface ListenOptions {
	retries?: number;
	retryDelayMs?: number;
}

/** Started after `client.login()`, so a request can never arrive before the cache is warm. */
export function startApi(client: TestifyClient, env: Env, options: ListenOptions = {}): RunningApi {
	const retries = options.retries ?? LISTEN_RETRIES;
	const retryDelayMs = options.retryDelayMs ?? LISTEN_RETRY_MS;
	const app = createApi(client, env);

	warnIfProxyUntrusted(client, env);

	// After the API and nowhere else: it is a catch-all, so anything registered behind it never runs.
	serveDashboard(app, dashboardRoot(), (path) => readLinkPreview(client, env, path));

	const { promise: ready, resolve: listening, reject: failed } = Promise.withResolvers<number>();

	let server: Server | null = null;
	let retry: NodeJS.Timeout | null = null;
	let closed = false;

	function attempt(remaining: number): void {
		if (closed) return;

		server = serve({ fetch: app.fetch, port: env.DASHBOARD_PORT, hostname: env.DASHBOARD_BIND }, (info) => {
			const api = `http://${env.DASHBOARD_BIND}:${String(info.port)}`;
			client.logger.info(
				{ api, open: siteUrl(env) ?? api },
				"[WEBSITE] The website is listening. Open it at the `open` address.",
			);
			listening(info.port);
		}) as Server;

		server.requestTimeout = REQUEST_TIMEOUT_MS;
		server.headersTimeout = HEADERS_TIMEOUT_MS;

		// A Node server throws on an unhandled `error` event, so a busy port needs a listener here.
		server.on("error", (error: NodeJS.ErrnoException) => {
			if (remaining > 0 && worthRetrying(error)) {
				client.logger.warn(
					{ port: env.DASHBOARD_PORT, attemptsLeft: remaining },
					"[WEBSITE] The port is still busy. Trying again shortly.",
				);
				retry = setTimeout(() => attempt(remaining - 1), retryDelayMs);
				retry.unref();
				return;
			}

			client.logger.error(
				{ err: error, port: env.DASHBOARD_PORT, bind: env.DASHBOARD_BIND },
				listenAdvice(error, env.DASHBOARD_PORT),
			);
			failed(error);
		});
	}

	attempt(retries);

	const running: RunningApi = {
		ready,
		close: () =>
			new Promise<void>((resolve) => {
				closed = true;
				if (retry !== null) clearTimeout(retry);
				if (server === null) return resolve();

				server.close(() => {
					resolve();
				});
			}),
	};

	client.api = running;
	return running;
}
