import { ButtonStyle } from "discord.js";
import { type IconName } from "@config/icons";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { ANTI_NUKE_PANEL_ID } from "@lib/antiNuke/antiNuke.constants";
import { button, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, text, withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { type AntiNukeHealth, type HealthCheck, type HealthLevel } from "@testify/shared";

const MARK: Readonly<Record<HealthLevel, IconName>> = { ok: "check", info: "info", warn: "warning", bad: "cross" };

const roles = (ids: readonly string[]) => ids.map((id) => `<@&${id}>`).join(", ");

/** One check in words; a line that names a fix says where to make it. */
export function healthLine(check: HealthCheck): string {
	switch (check.key) {
		case "botRole":
			return check.level === "ok"
				? "My role sits above every staff role and every role with a dangerous permission."
				: `These roles sit at or above mine, so I cannot act against their holders: ${roles(check.roleIds)}. Drag my role above them in **Server Settings → Roles**.`;
		case "botPermissions":
			return check.level === "ok"
				? "I have every permission I need to see and stop an attack."
				: `I am missing ${check.permissions.join(", ")}. Give my role them.`;
		case "watchdog":
			return check.level === "ok" ? "Anti-nuke is on." : "Anti-nuke is off, so nothing is watched.";
		case "alerts":
			return check.level === "ok"
				? "Alerts are posted in a channel as well as sent to the owner."
				: "Alerts only reach the owner by direct message. Pick a staff-only channel for them.";
		case "everyone":
			return check.level === "ok"
				? "@everyone holds no dangerous permission."
				: `@everyone holds ${check.permissions.join(", ")}, so anybody who joins can use it. Take it off in **Server Settings → Roles**.`;
		case "staff":
			return check.level === "ok"
				? "Staff levels are on."
				: "Staff levels are off, so moderators need Discord's own Ban, Kick and Manage Roles. With them on, staff moderate through me, within limits.";
		case "powerfulRoles":
			if (check.level === "warn") {
				return `These staff roles still hold Discord's own moderation permissions, which skip the limits: ${roles(check.roleIds)}. Take them off; their levels already cover it.`;
			}
			return check.roleIds.length === 0
				? "No role holds a dangerous permission it does not need."
				: `These roles hold a dangerous permission: ${roles(check.roleIds)}. Each is a way in for an attacker, so keep the list short.`;
		case "commandsHidden":
			if (check.level === "info") return "I could not read the command permissions to check what staff can see.";
			if (check.level === "ok") return "Every staff role can see the commands its level gives it.";
			return `${check.hidden
				.map((each) => `${roles([each.roleId])} cannot see ${each.commands.map((name) => `/${name}`).join(", ")}`)
				.join(
					"; ",
				)}. Allow the role on those commands in **Server Settings → Integrations**. Prefix commands work either way.`;
	}
}

export function healthPanel(
	health: AntiNukeHealth,
	ownerId: string,
): ContainerMessage & { allowedMentions: { parse: [] } } {
	const parts: ContainerPart[] = [
		text(`## ${icon("shield")} Health check`),
		text(
			health.worst === "bad"
				? `Something here stops anti-nuke working. Fix the ${icon("cross")} lines first.`
				: health.worst === "warn"
					? `Anti-nuke works, and the ${icon("warning")} lines would make it stronger.`
					: "Everything anti-nuke needs is in place.",
		),
		divider(),
		text(health.checks.map((check) => `${icon(MARK[check.level])} ${healthLine(check)}`).join("\n\n")),
		divider(),
		row(button({ id: customId(ANTI_NUKE_PANEL_ID, "settings", ownerId), label: "Back", style: ButtonStyle.Secondary })),
	];
	return withoutPings(containerMessage(container({ category: "moderation", parts })));
}
