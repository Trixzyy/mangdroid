import { PermissionFlagsBits } from "discord.js";
import { Hono } from "hono";
import { auditChange } from "@api/audit";
import { type ApiBindings, guildOf } from "@api/context";
import { ApiProblem } from "@api/errors";
import { requirePermission } from "@api/middleware/reach";
import { requireGuild } from "@api/middleware/session";
import { parseBody, parseParams } from "@api/validate";
import { liftSuspension } from "@database/repositories/staffRequestRepository";
import { applyStaffSettings, readStaffOverview } from "@lib/staff";
import { memberParams, STAFF_LEVELS, type StaffPatch, staffPatch } from "@testify/shared";

export const staff = new Hono<ApiBindings>();

staff.use("*", requireGuild);

function summarise(patch: StaffPatch): string {
	const parts: string[] = [];
	if (patch.enabled !== undefined) parts.push(patch.enabled ? "Turned staff levels on" : "Turned staff levels off");
	if (STAFF_LEVELS.some((level) => patch.levels?.[level] !== undefined)) parts.push("Changed the staff roles");
	if (patch.actions !== undefined && Object.keys(patch.actions).length > 0) {
		parts.push("Changed what each staff level may do");
	}
	if (patch.limits !== undefined) parts.push("Changed the limits per person");
	if (patch.requestChannelId !== undefined) parts.push("Changed where approval requests go");
	return parts.join(", ");
}

staff.get("/", async (context) => context.json(await readStaffOverview(guildOf(context))));

// Staff levels hand out the power to ban and kick, so only Administrator changes them, as `/staff` asks.
staff.patch("/", requirePermission(PermissionFlagsBits.Administrator), async (context) => {
	const guild = guildOf(context);
	const patch = await parseBody(context, staffPatch);
	const before = await readStaffOverview(guild);

	const saved = await applyStaffSettings(guild, patch, context.get("session")?.userId ?? null);
	await auditChange(context, { action: "staff.update", summary: summarise(patch), before, after: saved });

	return context.json(saved);
});

staff.delete("/suspensions/:userId", requirePermission(PermissionFlagsBits.Administrator), async (context) => {
	const guild = guildOf(context);
	const { userId } = parseParams(context, memberParams);
	const actor = context.get("session")?.userId ?? null;

	if (!(await liftSuspension(guild.id, userId, actor ?? "0"))) {
		throw new ApiProblem(404, "not_suspended", "That person is not suspended.");
	}
	await auditChange(context, { action: "staff.lift", summary: `Lifted the suspension of <@${userId}>` });

	return context.json(await readStaffOverview(guild));
});
