import { Hono } from "hono";
import { auditChange } from "@api/audit";
import { type ApiBindings, guildIdOf } from "@api/context";
import { requireGuild } from "@api/middleware/session";
import { parseBody } from "@api/validate";
import { getServerTheme, resetServerTheme, saveServerTheme } from "@database/repositories/themeRepository";
import { themePatch } from "@testify/shared";

export const guildTheme = new Hono<ApiBindings>();

guildTheme.use("*", requireGuild);

guildTheme.get("/", async (context) => context.json(await getServerTheme(guildIdOf(context))));

guildTheme.patch("/", async (context) => {
	const guildId = guildIdOf(context);
	const patch = await parseBody(context, themePatch);
	const before = await getServerTheme(guildId);
	const theme = await saveServerTheme(guildId, patch, context.get("session")?.userId ?? null);
	await auditChange(context, { action: "settings.theme", summary: "Changed the server theme", before, after: theme });
	return context.json(theme);
});

guildTheme.delete("/", async (context) => {
	const guildId = guildIdOf(context);
	const before = await getServerTheme(guildId);
	const theme = await resetServerTheme(guildId);
	await auditChange(context, { action: "settings.theme", summary: "Reset the server theme", before, after: theme });
	return context.json(theme);
});
