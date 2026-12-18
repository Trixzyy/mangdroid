import { type Context, Hono } from "hono";
import { z } from "zod";
import { answering, applicantOf } from "@api/applicationProblems";
import { type ApiBindings } from "@api/context";
import { notFound } from "@api/errors";
import { requireAuth } from "@api/middleware/session";
import { requireOauth } from "@api/oauth";
import { pictureResponse } from "@api/routes/apply";
import { rawGuilds } from "@api/routes/auth";
import { parseBody, parseParams, parseQuery } from "@api/validate";
import { findImage } from "@database/repositories/applicationRepository";
import {
	asBuffer,
	assessOn,
	decideOn,
	endInterviewOn,
	interviewOn,
	noteOn,
	readDetail,
	readReviewInbox,
	readReviewableServers,
	requireReviewer,
	retryRoleOn,
	voteOn,
} from "@lib/applications";
import {
	applicationIdParams,
	assessmentBody,
	decisionBody,
	imageIdParams,
	interviewBody,
	noteBody,
	reviewListQuery,
	snowflake,
	voteBody,
} from "@testify/shared";

/**
 * Staff's review of applications. Nothing here goes through `requireGuild`: Manage Server, the owner or a staff level
 * is asked live on every request, and a staff level opens these routes and nothing else of the dashboard.
 */
export const applications = new Hono<ApiBindings>();

applications.use("*", requireAuth);

const serverParams = z.object({ guildId: snowflake });

function guildFrom(context: Context<ApiBindings>) {
	const { guildId } = parseParams(context, serverParams);
	const guild = context.get("client").guilds.cache.get(guildId);
	// Answered as missing whatever the reason, so the route says nothing about a server the reader does not review.
	if (guild === undefined) throw notFound("not_reviewer", "You do not review applications in that server.");
	return guild;
}

const actorFrom = (context: Context<ApiBindings>) => {
	const applicant = applicantOf(context);
	return { id: applicant.id, name: applicant.username };
};

applications.get("/", async (context) => {
	const session = context.get("session");
	const client = context.get("client");
	const owner = session !== undefined && client.isOwner(session.userId);
	const memberOf =
		owner || session === undefined
			? null
			: new Set((await rawGuilds(requireOauth(context), session)).map((guild) => guild.id));
	return context.json(await readReviewableServers(client, applicantOf(context).id, memberOf));
});

applications.get("/:guildId", async (context) => {
	const guild = guildFrom(context);
	const query = parseQuery(context, reviewListQuery);
	return context.json(
		await answering(async () => readReviewInbox(context.get("client"), guild, applicantOf(context).id, query)),
	);
});

applications.get("/:guildId/images/:imageId", async (context) => {
	const guild = guildFrom(context);
	const { imageId } = parseParams(context, imageIdParams);
	await answering(async () => requireReviewer(context.get("client"), guild, applicantOf(context).id));
	const image = await findImage(guild.id, imageId);
	if (image === null) throw notFound("image_not_found", "There is no such picture.");
	return pictureResponse(image.contentType, asBuffer(image.data));
});

applications.get("/:guildId/:applicationId", async (context) => {
	const guild = guildFrom(context);
	const { applicationId } = parseParams(context, applicationIdParams);
	return context.json(
		await answering(async () => readDetail(context.get("client"), guild, applicantOf(context).id, applicationId)),
	);
});

applications.post("/:guildId/:applicationId/vote", async (context) => {
	const guild = guildFrom(context);
	const { applicationId } = parseParams(context, applicationIdParams);
	const body = await parseBody(context, voteBody);
	return context.json(
		await answering(async () => voteOn(context.get("client"), guild, actorFrom(context), applicationId, body)),
	);
});

applications.put("/:guildId/:applicationId/assessment", async (context) => {
	const guild = guildFrom(context);
	const { applicationId } = parseParams(context, applicationIdParams);
	const body = await parseBody(context, assessmentBody);
	return context.json(
		await answering(async () => assessOn(context.get("client"), guild, actorFrom(context), applicationId, body)),
	);
});

applications.post("/:guildId/:applicationId/notes", async (context) => {
	const guild = guildFrom(context);
	const { applicationId } = parseParams(context, applicationIdParams);
	const { text } = await parseBody(context, noteBody);
	return context.json(
		await answering(async () => noteOn(context.get("client"), guild, actorFrom(context), applicationId, text)),
		201,
	);
});

applications.post("/:guildId/:applicationId/interview", async (context) => {
	const guild = guildFrom(context);
	const { applicationId } = parseParams(context, applicationIdParams);
	const { message } = await parseBody(context, interviewBody);
	return context.json(
		await answering(async () => interviewOn(context.get("client"), guild, actorFrom(context), applicationId, message)),
	);
});

applications.post("/:guildId/:applicationId/interview/end", async (context) => {
	const guild = guildFrom(context);
	const { applicationId } = parseParams(context, applicationIdParams);
	return context.json(
		await answering(async () => endInterviewOn(context.get("client"), guild, actorFrom(context), applicationId)),
	);
});

applications.post("/:guildId/:applicationId/decision", async (context) => {
	const guild = guildFrom(context);
	const { applicationId } = parseParams(context, applicationIdParams);
	const body = await parseBody(context, decisionBody);
	return context.json(
		await answering(async () => decideOn(context.get("client"), guild, actorFrom(context), applicationId, body)),
	);
});

applications.post("/:guildId/:applicationId/role", async (context) => {
	const guild = guildFrom(context);
	const { applicationId } = parseParams(context, applicationIdParams);
	return context.json(
		await answering(async () => retryRoleOn(context.get("client"), guild, actorFrom(context), applicationId)),
	);
});
