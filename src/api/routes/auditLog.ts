import { PermissionFlagsBits } from "discord.js";
import { Hono } from "hono";
import { auditChange } from "@api/audit";
import { type ApiBindings, guildIdOf, guildOf, readerOf } from "@api/context";
import { badRequest } from "@api/errors";
import { requireGuild } from "@api/middleware/session";
import { parseBody } from "@api/validate";
import {
	disableAuditLog,
	getAuditLogConfig,
	setAuditIgnored,
	setAuditLogConfig,
} from "@database/repositories/auditLogRepository";
import { requireSendable } from "@lib/discord";
import { applyAuditMedia, ignoringSummary, readAuditIgnored, readAuditMedia, withHiddenIgnored } from "@lib/moderation";
import {
	AUDIT_EVENTS,
	AUDIT_IGNORE_LIMIT,
	auditIgnoredPutSchema,
	type AuditMediaResponse,
	auditMediaPutSchema,
	type AuditLogConfigResponse,
	type AuditLogPut,
	auditLogPutSchema,
	collapseEnabled,
	resolveEnabled,
} from "@testify/shared";

export const auditLog = new Hono<ApiBindings>();

auditLog.use("*", requireGuild);

/** No record is how the bot stores "off", so it becomes a disabled config a form can still render. */
async function configOf(guildId: string): Promise<AuditLogConfigResponse> {
	const stored = await getAuditLogConfig(guildId);

	if (stored === null) return { enabled: false, channelId: null, events: [...AUDIT_EVENTS], all: true };

	return {
		enabled: true,
		channelId: stored.channelId,
		events: resolveEnabled(stored.enabledLogs),
		all: stored.enabledLogs.includes("all"),
	};
}

auditLog.get("/", async (context) => context.json(await configOf(guildIdOf(context))));

auditLog.put("/", async (context) => {
	const guildId = guildIdOf(context);
	const next = await parseBody(context, auditLogPutSchema);
	const before = await configOf(guildId);

	if (next.enabled) {
		// There is nowhere to post without one, and the stored record requires it.
		if (next.channelId === null) throw badRequest("Choose a channel for the log before turning it on.");
		if (next.channelId !== before.channelId) {
			await requireSendable(guildOf(context), next.channelId, "en", [PermissionFlagsBits.EmbedLinks]);
		}

		await setAuditLogConfig(guildId, next.channelId, collapseEnabled(next.events));
	} else {
		await disableAuditLog(guildId);
		context.get("client").auditMedia.forgetGuild(guildId);
	}

	const after = await configOf(guildId);
	await auditChange(context, {
		action: "audit-log.update",
		summary: summarise(before, next),
		before: { enabled: before.enabled, channelId: before.channelId, events: before.events.length },
		after: { enabled: after.enabled, channelId: after.channelId, events: after.events.length },
	});

	return context.json(after);
});

function summarise(before: AuditLogConfigResponse, next: AuditLogPut): string {
	if (!next.enabled) return "Turned audit logging off";
	if (!before.enabled) return "Turned audit logging on";

	const parts: string[] = [];
	if (before.channelId !== next.channelId) parts.push("Moved the log channel");
	if (before.events.length !== next.events.length) parts.push(`Now logging ${String(next.events.length)} events`);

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
