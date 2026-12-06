import { PermissionFlagsBits } from "discord.js";
import { Hono } from "hono";
import { auditChange } from "@api/audit";
import { type ApiBindings, guildOf } from "@api/context";
import { requirePermission } from "@api/middleware/reach";
import { requireGuild } from "@api/middleware/session";
import { parseBody } from "@api/validate";
import { applyAntiNukeSettings, readAntiNukeOverview } from "@lib/antiNuke";
import { type AntiNukePatch, antiNukePatch } from "@testify/shared";

export const antiNuke = new Hono<ApiBindings>();

antiNuke.use("*", requireGuild);

function summarise(patch: AntiNukePatch): string {
	const parts: string[] = [];
	if (patch.enabled !== undefined) parts.push(patch.enabled ? "Turned anti-nuke on" : "Turned anti-nuke off");
	if (patch.tier !== undefined) parts.push(`Set anti-nuke to ${patch.tier}`);
	if (patch.alertChannelId !== undefined) parts.push("Changed where anti-nuke alerts go");
	if (patch.trustedUserIds !== undefined || patch.trustedRoleIds !== undefined)
		parts.push("Changed who anti-nuke trusts");
	return parts.join(", ");
}

antiNuke.get("/", async (context) => context.json(await readAntiNukeOverview(guildOf(context))));

// Trusting somebody exempts them from the watchdog, so only Administrator changes it, as the panel asks.
antiNuke.patch("/", requirePermission(PermissionFlagsBits.Administrator), async (context) => {
	const guild = guildOf(context);
	const patch = await parseBody(context, antiNukePatch);
	const before = await readAntiNukeOverview(guild);

	const saved = await applyAntiNukeSettings(guild, patch, context.get("session")?.userId ?? null);
	await auditChange(context, { action: "antinuke.update", summary: summarise(patch), before, after: saved });

	return context.json(saved);
});
