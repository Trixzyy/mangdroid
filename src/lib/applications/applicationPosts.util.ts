import { theme } from "@config/theme";
import { icon } from "@core/emoji";
import { linkButton, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, text, withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { escapeMarkdown, blockquote, discordTime } from "@lib/format/format.util";
import { type ApplicationConfig, type ApplicationStatus } from "@testify/shared";

/** What the bot posts about applications: the panel members open, staff's notice of one, and what the applicant is told. */

type Silent<Message extends object> = Message & { allowedMentions: { parse: [] } };

/** The panel is the server's own words, and a link to the website where the form is; nothing it says can ping. */
export function applicationPanel(
	config: Pick<ApplicationConfig, "panelTitle" | "panelDescription" | "buttonLabel" | "closed">,
	url: string,
): Silent<ContainerMessage> {
	const parts: ContainerPart[] = [text(`## ${config.panelTitle}\n${config.panelDescription}`)];
	if (config.closed) parts.push(divider(), text("-# Applications are closed for now."));
	parts.push(row(linkButton(config.buttonLabel, url, "pencil")));
	return withoutPings(containerMessage(container({ category: "moderation", parts })));
}

export interface ReviewNotice {
	userId: string;
	username: string;
	reference: string;
	status: ApplicationStatus;
	submittedAt: Date | null;
}

const statusLines = (): Partial<Record<ApplicationStatus, string>> => ({
	submitted: `${icon("clock")} **Waiting** for reviewers.`,
	reviewing: `${icon("clock")} **Being reviewed.**`,
	interview: `${icon("chat")} **Interview requested.**`,
	accepted: `${icon("check")} **Accepted.**`,
	rejected: `${icon("cross")} **Rejected.**`,
	withdrawn: `${icon("reply")} **Withdrawn** by the applicant.`,
	expired: `${icon("clock")} **Expired** without a decision.`,
});

/** Staff's notice names who applied and links the review; the answers stay on the website, behind the reviewer check. */
export function reviewNotice(application: ReviewNotice, url: string | null): Silent<ContainerMessage> {
	const sent = application.submittedAt === null ? "" : ` · ${discordTime(application.submittedAt, "f")}`;
	const parts: ContainerPart[] = [
		text(
			`## ${icon("pencil")} New moderator application\n<@${application.userId}> (${escapeMarkdown(application.username)}) applied.`,
		),
		text(`-# Reference \`${application.reference}\` · ${application.userId}${sent}`),
		divider(),
		text(statusLines()[application.status] ?? ""),
	];
	if (url !== null) parts.push(row(linkButton("Open the application", url, "search")));

	const finished = application.status === "accepted" || application.status === "rejected";
	const accent = application.status === "accepted" ? theme.colours.success : theme.colours.error;
	return withoutPings(containerMessage(container(finished ? { accent, parts } : { category: "moderation", parts })));
}

export type ApplicantNotice = "submitted" | "interview" | "accepted" | "rejected";

/** What the applicant is told in a direct message, with whatever staff chose to say. */
export function applicantMessage(
	kind: ApplicantNotice,
	guildName: string,
	reference: string,
	message: string,
	url: string | null,
): string {
	const opening: Record<ApplicantNotice, string> = {
		submitted: `${icon("pencil")} Your application to **${escapeMarkdown(guildName)}** was sent. Staff will look at it soon.`,
		interview: `${icon("chat")} Staff at **${escapeMarkdown(guildName)}** would like to interview you about your application.`,
		accepted: `${icon("check")} Your application to **${escapeMarkdown(guildName)}** was accepted.`,
		rejected: `Your application to **${escapeMarkdown(guildName)}** was not accepted this time.`,
	};
	const lines = [opening[kind]];
	if (message !== "") lines.push(blockquote(message));
	lines.push(`-# Reference \`${reference}\`${url === null ? "" : ` · ${url}`}`);
	return lines.join("\n");
}
