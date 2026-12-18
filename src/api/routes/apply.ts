import { Hono } from "hono";
import { z } from "zod";
import { answering, applicantOf, mfaReader } from "@api/applicationProblems";
import { type ApiBindings } from "@api/context";
import { notFound } from "@api/errors";
import { requireAuth } from "@api/middleware/session";
import { parseBody, parseParams } from "@api/validate";
import { findImage } from "@database/repositories/applicationRepository";
import { asBuffer, readApplyForm, saveOwnDraft, submitOwn, withdrawOwn } from "@lib/applications";
import { draftBody, imageIdParams, snowflake, submitBody } from "@testify/shared";

/** The applicant's own side: the form, their draft, sending and taking it back; whose it is comes from the session. */
export const apply = new Hono<ApiBindings>();

apply.use("*", requireAuth);

const serverParams = z.object({ guildId: snowflake });

const notTaking = () => notFound("not_taking_applications", "That server is not taking applications.");

apply.get("/:guildId", async (context) => {
	const { guildId } = parseParams(context, serverParams);
	const form = await readApplyForm(context.get("client"), guildId, applicantOf(context), mfaReader(context));
	if (form === null) throw notTaking();
	return context.json(form);
});

apply.put("/:guildId/draft", async (context) => {
	const { guildId } = parseParams(context, serverParams);
	const body = await parseBody(context, draftBody);
	const saved = await answering(async () =>
		saveOwnDraft(context.get("client"), guildId, applicantOf(context), body, mfaReader(context)),
	);
	if (saved === null) throw notTaking();
	return context.json(saved);
});

apply.post("/:guildId/submit", async (context) => {
	const { guildId } = parseParams(context, serverParams);
	const body = await parseBody(context, submitBody);
	const sent = await answering(async () =>
		submitOwn(context.get("client"), guildId, applicantOf(context), body, mfaReader(context)),
	);
	if (sent === null) throw notTaking();
	return context.json(sent, 201);
});

apply.post("/:guildId/withdraw", async (context) => {
	const { guildId } = parseParams(context, serverParams);
	const result = await answering(async () => withdrawOwn(context.get("client"), guildId, applicantOf(context)));
	if (result === null) throw notTaking();
	return result === "deleted" ? context.body(null, 204) : context.json(result);
});

/** A scenario picture, only to a member of its server; nothing about the picture is trusted but its checked type. */
apply.get("/:guildId/images/:imageId", async (context) => {
	const { guildId } = parseParams(context, serverParams);
	const { imageId } = parseParams(context, imageIdParams);
	const guild = context.get("client").guilds.cache.get(guildId);
	const member = guild === undefined ? null : await guild.members.fetch(applicantOf(context).id).catch(() => null);
	const image = member === null ? null : await findImage(guildId, imageId);
	if (image === null) throw notFound("image_not_found", "There is no such picture.");

	return pictureResponse(image.contentType, asBuffer(image.data));
});

/** Served as what it was checked to be, never sniffed again by the browser, and kept by nobody in between. */
export function pictureResponse(contentType: string, data: Buffer): Response {
	return new Response(new Uint8Array(data), {
		status: 200,
		headers: {
			"Content-Type": contentType,
			"Content-Length": String(data.length),
			"Cache-Control": "private, max-age=300",
			"Content-Security-Policy": "default-src 'none'; sandbox",
			"Content-Disposition": "inline",
			"X-Content-Type-Options": "nosniff",
		},
	});
}
