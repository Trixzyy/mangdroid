import { PermissionFlagsBits } from "discord.js";
import { Hono } from "hono";
import { auditSettings } from "@api/audit";
import { type ApiBindings, guildOf } from "@api/context";
import { requirePermission } from "@api/middleware/reach";
import { requireGuild } from "@api/middleware/session";
import { parseBody, parseQuery } from "@api/validate";
import { applyCaseSettings, readCases, readCaseSettings } from "@lib/moderation";
import { casePatch, caseQuery } from "@testify/shared";

export const cases = new Hono<ApiBindings>();

function caseSettingsSummary(change: {
	logChannelId?: string | null | undefined;
	outside?: boolean | undefined;
}): string {
	if (change.logChannelId === undefined) {
		return change.outside === false
			? "Stopped recording moderation done in Discord as cases"
			: "Recording moderation done in Discord as cases";
	}
	return change.logChannelId === null
		? "Stopped posting moderation cases"
		: `Moderation cases posted in <#${change.logChannelId}>`;
}

cases.use("*", requireGuild);

/** Registered before any route with a parameter, so "settings" is never read as one. */
cases.get("/settings", async (context) => context.json(await readCaseSettings(guildOf(context))));

cases.put("/settings", async (context) => {
	const guild = guildOf(context);
	const change = await parseBody(context, casePatch);
	const before = await readCaseSettings(guild);

	const settings = await applyCaseSettings(guild, change, context.get("session")?.userId ?? null);
	await auditSettings(context, {
		action: "cases.settings",
		before,
		after: settings,
		summary: caseSettingsSummary(change),
	});

	return context.json(settings);
});

cases.get("/", requirePermission(PermissionFlagsBits.ModerateMembers), async (context) => {
	const { page, q, action } = parseQuery(context, caseQuery);
	return context.json(
		await readCases(guildOf(context).id, { page, query: q, ...(action === undefined ? {} : { action }) }),
	);
});
