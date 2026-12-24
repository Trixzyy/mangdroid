import { ButtonStyle } from "discord.js";
import { theme } from "@config/theme";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { type StaffRequest } from "@database/repositories/staffRequestRepository";
import { button, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, text, withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { escapeMarkdown, discordTime } from "@lib/format/format.util";
import { STAFF_REQUEST_ID } from "@lib/staff/staff.constants";
import { LEVEL_NAMES } from "@lib/staff/staffActions.util";
import { ACTION_NAMES } from "@lib/staff/staffPanel.util";
import { STAFF_LIMITS } from "@testify/shared";

type Quiet = ContainerMessage & { allowedMentions: { parse: [] } };

/** What became of a request, and what the command answered when it ran. */
export type RequestOutcome =
	| { kind: "pending" }
	| { kind: "approved"; by: string; ok: boolean; lines: string[] }
	| { kind: "denied"; by: string }
	| { kind: "expired" };

function outcomeLines(outcome: RequestOutcome): string[] {
	switch (outcome.kind) {
		case "pending":
			return [];
		case "approved":
			return [
				outcome.ok
					? `${icon("check")} **Approved** by ${outcome.by} and done.`
					: `${icon("warning")} **Approved** by ${outcome.by}, but it could not be done.`,
				...outcome.lines.map((line) => `> ${line}`),
			];
		case "denied":
			return [`${icon("cross")} **Refused** by ${outcome.by}.`];
		case "expired":
			return [`${icon("clock")} **Expired** — nobody approved it in time.`];
	}
}

/** The post in the request channel; its buttons go once it is decided. */
export function staffRequestPost(request: StaffRequest, outcome: RequestOutcome): Quiet {
	const who = request.level === null ? "" : ` (${LEVEL_NAMES[request.level]})`;
	const parts: ContainerPart[] = [
		text(
			`## ${icon("shield")} Approval needed\n<@${request.requesterId}>${who} has reached their limit for **${ACTION_NAMES[request.action]}** ` +
				`in ${String(STAFF_LIMITS.windowMinutes)} minutes and asked to run:\n\`\`\`\n${request.summary}\n\`\`\``,
		),
		text(
			`-# From ${escapeMarkdown(request.requesterName)} · ${request.requesterId} · ${discordTime(request.createdAt, "R")}`,
		),
	];

	if (outcome.kind === "pending") {
		parts.push(
			divider(),
			text(`Somebody else at their level or above can approve it. It expires ${discordTime(request.expiresAt, "R")}.`),
			row(
				button({
					id: customId(STAFF_REQUEST_ID, "approve", request.id),
					label: "Approve",
					style: ButtonStyle.Success,
				}),
				button({ id: customId(STAFF_REQUEST_ID, "deny", request.id), label: "Refuse", style: ButtonStyle.Danger }),
			),
		);
		return withoutPings(containerMessage(container({ category: "moderation", parts })));
	}

	parts.push(divider(), text(outcomeLines(outcome).join("\n")));
	const accent = outcome.kind === "approved" && outcome.ok ? theme.colours.success : theme.colours.error;
	return withoutPings(containerMessage(container({ accent, parts })));
}

/** Posted when somebody is suspended; the Lift button is for Administrator. */
export function suspensionPost(
	suspended: { userId: string; username: string; reason: string },
	lifted: { by: string } | null = null,
): Quiet {
	const parts: ContainerPart[] = [
		text(
			`## ${icon("cross")} Staff member suspended\n<@${suspended.userId}> (${escapeMarkdown(suspended.username)}) can no longer use the moderation ` +
				`commands here. ${suspended.reason}\nTheir roles are left alone.`,
		),
	];
	if (lifted === null) {
		parts.push(
			row(
				button({
					id: customId(STAFF_REQUEST_ID, "lift", suspended.userId),
					label: "Lift the suspension",
					style: ButtonStyle.Secondary,
				}),
			),
		);
	} else {
		parts.push(divider(), text(`${icon("check")} **Lifted** by ${lifted.by}.`));
	}
	return withoutPings(containerMessage(container({ category: "moderation", parts })));
}
