import { Hono } from "hono";
import { type ApiBindings, guildIdOf } from "@api/context";
import { requireGuild } from "@api/middleware/session";
import { parseQuery } from "@api/validate";
import { readMoneyReport } from "@lib/economy";
import { moneyQuery } from "@testify/shared";

/** What the server's economy holds and where its money comes from and goes, by finished day. Read-only, names nobody. */
export const money = new Hono<ApiBindings>();

money.use("*", requireGuild);

money.get("/", async (context) => {
	const { days } = parseQuery(context, moneyQuery);

	return context.json(await readMoneyReport(guildIdOf(context), days));
});
