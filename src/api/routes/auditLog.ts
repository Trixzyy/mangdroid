import { Hono } from "hono";
import { auditChange, counted } from "@api/audit";
import { actorOf, type ApiBindings, guildIdOf, guildOf, readerOf } from "@api/context";
import { badRequest, tooManyRequests } from "@api/errors";
import { requireGuild } from "@api/middleware/session";
import { parseBody } from "@api/validate";
import { SECOND_MS } from "@config/constants";
import { setAuditIgnored } from "@database/repositories/auditLogRepository";
import { withoutMarks } from "@lib/format";
import {
	applyAuditLog,
	applyAuditMedia,
	checkAuditTest,
	ignoringSummary,
	readAuditIgnored,
	readAuditLogOverview,
	readAuditMedia,
	sendAuditLogTest,
	withHiddenIgnored,
} from "@lib/moderation";
import {
	AUDIT_IGNORE_LIMIT,
	auditIgnoredPutSchema,
	type AuditLogConfigResponse,
	auditLogPatchSchema,
	type AuditLogTestResult,
	type AuditMediaResponse,
	auditMediaPutSchema,
} from "@testify/shared";

export const auditLog = new Hono<ApiBindings>();

auditLog.use("*", requireGuild);

auditLog.get("/", async (context) => context.json(await readAuditLogOverview(guildOf(context))));

auditLog.patch("/", async (context) => {
	const guild = guildOf(context);
	const patch = await parseBody(context, auditLogPatchSchema);
	const before = await readAuditLogOverview(guild);
	const after = await applyAuditLog(guild, patch);
	if (!after.enabled) context.get("client").auditMedia.forgetGuild(guild.id);

	await auditChange(context, {
		action: "audit-log.update",
		summary: summarise(before, after),
		before: kept(before),
		after: kept(after),
	});

	return context.json(after);
});

auditLog.post("/test", async (context) => {
	const guild = guildOf(context);
	const { id: askedBy } = actorOf(context);
	const verdict = checkAuditTest(guild.id, askedBy);
	if (!verdict.allowed) throw tooManyRequests(Math.ceil(verdict.retryAfterMs / SECOND_MS));

	const sent = await sendAuditLogTest(context.get("client"), guild, askedBy);
	const arrived = sent.results.filter(({ delivered }) => delivered).length;
	await auditChange(context, {
		action: "audit-log.test",
		summary: `Sent an audit log test, which reached ${String(arrived)} of ${String(sent.results.length)} channels`,
		after: { reached: arrived, of: sent.results.length },
	});

	return context.json({
		results: sent.results.map((one) => ({ ...one, reason: one.reason === null ? null : withoutMarks(one.reason) })),
	} satisfies AuditLogTestResult);
});

function kept({ enabled, channelId, events, routes }: AuditLogConfigResponse): Record<string, unknown> {
	return { enabled, channelId, events: events.length, routes };
}

function summarise(before: AuditLogConfigResponse, after: AuditLogConfigResponse): string {
	if (!after.enabled) return "Turned audit logging off";
	if (!before.enabled) return "Turned audit logging on";

	const parts: string[] = [];
	if (before.channelId !== after.channelId) parts.push("Moved the log channel");
	if (JSON.stringify(before.routes) !== JSON.stringify(after.routes))
		parts.push("Changed which channel each log goes to");
	if (JSON.stringify(before.events) !== JSON.stringify(after.events))
		parts.push(`Now logging ${counted(after.events.length, "event")}`);

	return parts.length === 0 ? "Changed the audit log settings" : parts.join(", ");
}

function mediaOf(context: Parameters<typeof guildOf>[0]): Promise<AuditMediaResponse> {
	return readAuditMedia(context.get("client"), guildOf(context));
}

auditLog.get("/media", async (context) => context.json(await mediaOf(context)));

auditLog.put("/media", async (context) => {
	const guildId = guildIdOf(context);
	const next = await parseBody(context, auditMediaPutSchema);
	const before = await mediaOf(context);
	if (!before.available) throw badRequest("Turn audit logging on before choosing what it keeps copies of.");

	await applyAuditMedia(context.get("client"), guildId, { ...next, kinds: [...new Set(next.kinds)] });
	const after = await mediaOf(context);
	await auditChange(context, {
		action: "audit-log.media",
		summary:
			before.media.enabled === after.media.enabled
				? "Changed which media the audit log keeps copies of"
				: after.media.enabled
					? "Turned on media copies in the audit log"
					: "Turned off media copies in the audit log",
		before: before.media,
		after: after.media,
	});

	return context.json(after);
});

auditLog.get("/ignored", async (context) => context.json(await readAuditIgnored(guildOf(context), readerOf(context))));

auditLog.put("/ignored", async (context) => {
	const guild = guildOf(context);
	const reader = readerOf(context);
	const next = await parseBody(context, auditIgnoredPutSchema);
	const before = await readAuditIgnored(guild, reader);
	if (!before.available) throw badRequest("Turn audit logging on before choosing channels for it to ignore.");

	const channelIds = await withHiddenIgnored(guild, reader, next.channelIds);
	if (channelIds.length > AUDIT_IGNORE_LIMIT) {
		throw badRequest(`The audit log can ignore ${String(AUDIT_IGNORE_LIMIT)} channels and categories at most.`);
	}

	await setAuditIgnored(guild.id, channelIds);
	const after = await readAuditIgnored(guild, reader);
	await auditChange(context, {
		action: "audit-log.ignored",
		summary: ignoringSummary(channelIds.length),
		before: { ignoredChannelIds: before.channelIds },
		after: { ignoredChannelIds: after.channelIds },
	});

	return context.json(after);
});
