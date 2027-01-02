import { Hono } from "hono";
import { type ApiBindings, guildOf } from "@api/context";
import { requireGuild } from "@api/middleware/session";
import { parseQuery } from "@api/validate";
import { readLiveEconomy } from "@lib/economy";
import { liveEconomyQuery } from "@testify/shared";

/** The server's economy as it is at this moment: who holds what, which jobs they have, and how it has grown. Read-only. */
export const liveEconomy = new Hono<ApiBindings>();

liveEconomy.use("*", requireGuild);

liveEconomy.get("/", async (context) => {
	const { window } = parseQuery(context, liveEconomyQuery);

	return context.json(await readLiveEconomy(guildOf(context), window));
});
