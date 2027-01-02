import { type Guild, PermissionFlagsBits } from "discord.js";
import { type Context, Hono } from "hono";
import { auditChange } from "@api/audit";
import { type ApiBindings, guildOf } from "@api/context";
import { badRequest, notFound } from "@api/errors";
import { holdsPermission } from "@api/middleware/reach";
import { requireGuild } from "@api/middleware/session";
import { parseBody, parseParams } from "@api/validate";
import { findGiveaway, type StoredGiveaway } from "@database/repositories/giveawayRepository";
import { GIFT_CHOICES, giftName } from "@lib/economy";
import {
	changeGiveaway,
	deleteGiveaway,
	endGiveaway,
	listGiveaways,
	rerollGiveaway,
	startGiveaway,
	startGiveawayNow,
	unavailableKinds,
} from "@lib/giveaways";
import { giveawayEdit, type GiveawayList, giveawayParams, giveawayReroll, giveawayStart } from "@testify/shared";

export const giveaways = new Hono<ApiBindings>();

giveaways.use("*", requireGuild);

async function listFor(context: Context<ApiBindings>, guild: Guild): Promise<GiveawayList> {
	const client = context.get("client");
	const { mayGive } = giverOf(context);
	return {
		giveaways: await listGiveaways(client, guild.id),
		unavailable: await unavailableKinds(client, guild.id),
		gifts: mayGive && !client.featuresOff.has("economy") ? [...GIFT_CHOICES] : null,
	};
}

/** Giving out what the economy sells asks what `/give` does, whichever way it leaves the bot. */
const giverOf = (context: Context<ApiBindings>): { mayGive: boolean } => ({
	mayGive: holdsPermission(context, PermissionFlagsBits.Administrator),
});

async function existing(context: Context<ApiBindings>, guild: Guild): Promise<StoredGiveaway> {
	const { giveawayId } = parseParams(context, giveawayParams);
	const found = await findGiveaway(guild.id, giveawayId);
	if (found === null) throw notFound("giveaway_not_found", "There is no giveaway with that id in this server.");
	return found;
}

function requireChannel(guild: Guild, channelId: string | undefined): void {
	if (channelId !== undefined && guild.channels.cache.get(channelId) === undefined) {
		throw badRequest("That channel is not in this server.");
	}
}

giveaways.get("/", async (context) => context.json(await listFor(context, guildOf(context))));

giveaways.post("/", async (context) => {
	const guild = guildOf(context);
	const { startAt, ...body } = await parseBody(context, giveawayStart);
	requireChannel(guild, body.channelId);

	const hostedBy = context.get("session")?.userId;
	if (hostedBy === undefined) throw badRequest("Sign in again to start a giveaway.");

	await startGiveaway(
		context.get("client"),
		guild,
		{
			...body,
			startAt: startAt === null ? null : new Date(startAt),
			hostedBy,
		},
		giverOf(context),
	);
	const handed = body.gift === null ? "" : `, which hands over ${giftName(body.gift) ?? ""}`;
	await auditChange(
		context,
		startAt === null
			? { action: "giveaway.start", summary: `Started a giveaway for ${body.prize}${handed}` }
			: { action: "giveaway.schedule", summary: `Scheduled a giveaway for ${body.prize}${handed}` },
	);

	return context.json(await listFor(context, guild));
});

giveaways.put("/:giveawayId", async (context) => {
	const guild = guildOf(context);
	const { id, prize } = await existing(context, guild);
	const { endAt, startAt, ...changes } = await parseBody(context, giveawayEdit);
	requireChannel(guild, changes.channelId);

	await changeGiveaway(
		context.get("client"),
		guild,
		id,
		{
			...changes,
			...(endAt === undefined ? {} : { endAt: new Date(endAt) }),
			...(startAt === undefined ? {} : { startAt: new Date(startAt) }),
		},
		giverOf(context),
	);
	await auditChange(context, { action: "giveaway.edit", summary: `Changed the giveaway for ${prize}` });

	return context.json(await listFor(context, guild));
});

giveaways.post("/:giveawayId/start", async (context) => {
	const guild = guildOf(context);
	const { id, prize } = await existing(context, guild);

	await startGiveawayNow(context.get("client"), guild, id);
	await auditChange(context, { action: "giveaway.start", summary: `Started the scheduled giveaway for ${prize}` });

	return context.json(await listFor(context, guild));
});

giveaways.post("/:giveawayId/end", async (context) => {
	const guild = guildOf(context);
	const { id, prize } = await existing(context, guild);

	await endGiveaway(context.get("client"), guild.id, id);
	await auditChange(context, { action: "giveaway.end", summary: `Ended the giveaway for ${prize}` });

	return context.json(await listFor(context, guild));
});

giveaways.post("/:giveawayId/reroll", async (context) => {
	const guild = guildOf(context);
	const { id, prize } = await existing(context, guild);
	const { winnerId } = await parseBody(context, giveawayReroll);

	await rerollGiveaway(context.get("client"), guild, id, winnerId ?? null, giverOf(context));
	await auditChange(context, { action: "giveaway.reroll", summary: `Drew new winners for ${prize}` });

	return context.json(await listFor(context, guild));
});

giveaways.delete("/:giveawayId", async (context) => {
	const guild = guildOf(context);
	const { id, prize } = await existing(context, guild);

	await deleteGiveaway(context.get("client"), guild.id, id);
	await auditChange(context, { action: "giveaway.delete", summary: `Deleted the giveaway for ${prize}` });

	return context.json(await listFor(context, guild));
});
