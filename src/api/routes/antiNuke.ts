import { PermissionFlagsBits } from "discord.js";
import { Hono } from "hono";
import { auditChange } from "@api/audit";
import { type ApiBindings, guildOf } from "@api/context";
import { ApiProblem } from "@api/errors";
import { requirePermission } from "@api/middleware/reach";
import { requireGuild } from "@api/middleware/session";
import { parseBody, parseParams } from "@api/validate";
import { toError } from "@core/errors";
import { findIncident } from "@database";
import {
	applyAntiNukeSettings,
	planUndo,
	readAntiNuke,
	readAntiNukeHealth,
	readAntiNukeOverview,
	standDown,
	tell,
	undoIncident,
	undoneMessage,
} from "@lib/antiNuke";
import { escapeMarkdown } from "@lib/format";
import { type AntiNukePatch, antiNukePatch, incidentParams, type IncidentStatus } from "@testify/shared";

export const antiNuke = new Hono<ApiBindings>();

antiNuke.use("*", requireGuild);

function summarise(patch: AntiNukePatch): string {
	const parts: string[] = [];
	if (patch.enabled !== undefined) parts.push(patch.enabled ? "Turned anti-nuke on" : "Turned anti-nuke off");
	if (patch.tier !== undefined) parts.push(`Set anti-nuke to ${patch.tier}`);
	if (patch.alertChannelId !== undefined) parts.push("Changed where anti-nuke alerts go");
	if (patch.trustedUserIds !== undefined || patch.trustedRoleIds !== undefined)
		parts.push("Changed who anti-nuke trusts");
	if (patch.autoUndo !== undefined)
		parts.push(patch.autoUndo ? "Turned on automatic undo" : "Turned off automatic undo");
	return parts.join(", ");
}

antiNuke.get("/", async (context) => context.json(await readAntiNukeOverview(guildOf(context))));

antiNuke.get("/health", async (context) =>
	context.json(await readAntiNukeHealth(context.get("client"), guildOf(context))),
);

// Trusting somebody exempts them from the watchdog, so only Administrator changes it, as the panel asks.
antiNuke.patch("/", requirePermission(PermissionFlagsBits.Administrator), async (context) => {
	const guild = guildOf(context);
	const patch = await parseBody(context, antiNukePatch);
	const before = await readAntiNukeOverview(guild);

	const saved = await applyAntiNukeSettings(guild, patch, context.get("session")?.userId ?? null);
	await auditChange(context, { action: "antinuke.update", summary: summarise(patch), before, after: saved });

	return context.json(saved);
});

const UNDOABLE: readonly IncidentStatus[] = ["contained", "reported", "interrupted"];

async function incidentOf(context: Parameters<typeof guildOf>[0]) {
	const { incidentId } = parseParams(context, incidentParams);
	const incident = await findIncident(guildOf(context).id, incidentId);
	if (incident === null) throw new ApiProblem(404, "incident_not_found", "That incident has expired.");
	return incident;
}

// Undo makes roles and channels and lifts bans, so it asks what changing anti-nuke asks.
antiNuke.get("/incidents/:incidentId/plan", requirePermission(PermissionFlagsBits.Administrator), async (context) => {
	const incident = await incidentOf(context);
	return context.json({ plan: planUndo(incident), undoable: UNDOABLE.includes(incident.status) });
});

antiNuke.post("/incidents/:incidentId/undo", requirePermission(PermissionFlagsBits.Administrator), async (context) => {
	const guild = guildOf(context);
	const incident = await incidentOf(context);
	if (!UNDOABLE.includes(incident.status)) {
		throw new ApiProblem(409, "incident_not_undoable", "That incident is being dealt with or was already undone.");
	}
	const session = context.get("session");
	const by = { id: session?.userId ?? "", name: session?.username ?? "the dashboard" };
	const client = context.get("client");

	// An undo can take minutes, so it is answered at once and runs on; the result is posted where the alert went.
	void (async () => {
		try {
			const outcome = await undoIncident(client, guild, incident.id, by);
			if (outcome.kind === "done") {
				await tell(
					client,
					guild,
					await readAntiNuke(guild.id),
					undoneMessage(outcome.lines, `by ${escapeMarkdown(by.name)}`),
				);
			}
		} catch (error) {
			client.logger.warn({ err: toError(error), guildId: guild.id }, "[ANTI_NUKE] An undo could not run.");
		}
	})();

	await auditChange(context, { action: "antinuke.undo", summary: `Undid the attack by ${incident.executorName}` });
	return context.json({ accepted: true }, 202);
});

antiNuke.post("/alarm/end", requirePermission(PermissionFlagsBits.Administrator), async (context) => {
	const guild = guildOf(context);
	const name = context.get("session")?.username ?? "Somebody on the dashboard";
	if (!(await standDown(context.get("client"), guild, name))) {
		throw new ApiProblem(409, "alarm_not_raised", "The alarm is not raised.");
	}
	await auditChange(context, { action: "antinuke.alarm", summary: "Stood the anti-nuke alarm down" });
	return context.json(await readAntiNukeOverview(guild));
});
