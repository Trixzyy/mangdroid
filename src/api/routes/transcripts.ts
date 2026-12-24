import { PermissionFlagsBits } from "discord.js";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { type ApiBindings } from "@api/context";
import { paramsOr } from "@api/validate";
import { findBlacklistEntry } from "@database/repositories/blacklistRepository";
import { getTicketSetup } from "@database/repositories/ticketRepository";
import {
	findTranscriptByHash,
	findTranscriptById,
	findTranscriptImage,
} from "@database/repositories/ticketTranscriptRepository";
import { mayReadTranscript, pageFor, TOKEN_PATTERN, transcriptSettingsOf, transcriptTokenHash } from "@lib/tickets";

/**
 * A closed ticket's page at `/t/<token>`, and at `/t/r/<id>` for the dashboard's list. Either way the reader signs in
 * and is checked against the server live; the address alone opens nothing.
 */
export const transcripts = new Hono<ApiBindings>();

const TOKEN = z.string().regex(TOKEN_PATTERN);
const OBJECT_ID = z.string().regex(/^[a-f0-9]{24}$/);
const INDEX = z
	.string()
	.regex(/^\d{1,3}$/)
	.transform(Number);

const byToken = z.object({ token: TOKEN });
const byTokenImage = z.object({ token: TOKEN, index: INDEX });
const byId = z.object({ id: OBJECT_ID });
const byIdImage = z.object({ id: OBJECT_ID, index: INDEX });

/** One answer for every refusal, so a link's existence is never confirmed to somebody who may not read it. */
function unavailable(context: Context<ApiBindings>): Response {
	return context.html(
		'<!doctype html><html lang="en"><meta charset="utf-8"><title>Transcript not available</title><body style="font-family:system-ui;max-width:40rem;margin:4rem auto;padding:0 1rem"><h1>This transcript is not available</h1><p>It may have expired, or your account may not be allowed to read it.</p></body></html>',
		404,
	);
}

interface Lookup {
	kind: "token" | "id";
	key: string;
}

async function readable(context: Context<ApiBindings>, lookup: Lookup) {
	const session = context.get("session");
	if (session === undefined) return null;

	if ((await findBlacklistEntry(session.userId)) !== null) return null;

	const transcript =
		lookup.kind === "token"
			? await findTranscriptByHash(transcriptTokenHash(lookup.key))
			: await findTranscriptById(lookup.key);
	if (transcript === null) return null;

	const guild = context.get("client").guilds.cache.get(transcript.guildId);
	if (guild === undefined) return null;

	// Live, so somebody who has left or lost the staff role since the ticket closed can no longer read it.
	const member = await guild.members.fetch(session.userId).catch(() => null);
	const setup = await getTicketSetup(guild.id, { evenIfOff: true });
	const allowed = mayReadTranscript(
		transcript,
		transcriptSettingsOf(setup, true),
		member === null
			? null
			: {
					userId: member.id,
					managesServer: member.permissions.has(PermissionFlagsBits.ManageGuild),
					roleIds: new Set(member.roles.cache.keys()),
				},
		setup?.handlerRoleId ?? null,
	);
	return allowed ? transcript : null;
}

async function page(context: Context<ApiBindings>, lookup: Lookup | null): Promise<Response> {
	if (lookup === null) return unavailable(context);
	const base = lookup.kind === "token" ? `/t/${lookup.key}` : `/t/r/${lookup.key}`;
	if (context.get("session") === undefined) {
		return context.redirect(`/api/auth/login?returnTo=${base}`, 302);
	}

	const transcript = await readable(context, lookup);
	if (transcript === null) return unavailable(context);
	return context.html(pageFor(transcript, `${base}/m/`));
}

async function image(context: Context<ApiBindings>, lookup: Lookup | null, index: number): Promise<Response> {
	if (lookup === null) return unavailable(context);
	const transcript = await readable(context, lookup);
	if (transcript === null) return unavailable(context);

	const file = await findTranscriptImage(transcript._id, index);
	if (file === null) return unavailable(context);
	return context.body(new Uint8Array(file.data), 200, { "Content-Type": file.contentType });
}

transcripts.get("/r/:id", (context) => {
	const params = paramsOr(context, byId);
	return page(context, params === null ? null : { kind: "id", key: params.id });
});

transcripts.get("/r/:id/m/:index", (context) => {
	const params = paramsOr(context, byIdImage);
	return image(context, params === null ? null : { kind: "id", key: params.id }, params?.index ?? 0);
});

transcripts.get("/:token", (context) => {
	const params = paramsOr(context, byToken);
	return page(context, params === null ? null : { kind: "token", key: params.token });
});

transcripts.get("/:token/m/:index", (context) => {
	const params = paramsOr(context, byTokenImage);
	return image(context, params === null ? null : { kind: "token", key: params.token }, params?.index ?? 0);
});
