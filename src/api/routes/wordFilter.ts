import { PermissionFlagsBits } from "discord.js";
import { Hono } from "hono";
import { auditSettings } from "@api/audit";
import { type ApiBindings, guildOf } from "@api/context";
import { requirePermission } from "@api/middleware/reach";
import { requireGuild } from "@api/middleware/session";
import { parseBody } from "@api/validate";
import { applyWordFilterSettings, readWordFilterSettings } from "@lib/wordFilter";
import { WORD_TIERS, type WordFilterPatch, wordFilterPatch } from "@testify/shared";

export const wordFilter = new Hono<ApiBindings>();

wordFilter.use("*", requireGuild);

const TIER_NAMES = { slurs: "the slur filter", custom: "your own words", profanity: "the swearing filter" } as const;

function summarise(patch: WordFilterPatch): string {
	const parts: string[] = [];
	for (const tier of WORD_TIERS) {
		const on = patch[tier];
		if (on !== undefined) parts.push(`Turned ${TIER_NAMES[tier]} ${on ? "on" : "off"}`);
	}
	if (patch.customWords !== undefined) parts.push("Changed the blocked words");
	if (patch.allowWords !== undefined) parts.push("Changed the allowed words");
	if (patch.alertChannelId !== undefined) parts.push("Moved word filter alerts");
	if (patch.nativeSync !== undefined)
		parts.push(patch.nativeSync ? "Copied the slur filter to Discord's AutoMod" : "Stopped copying to AutoMod");
	return parts.length > 0 ? parts.join(", ") : "Changed the word filter";
}

wordFilter.get("/", async (context) => context.json(await readWordFilterSettings(guildOf(context))));

// The filter can time members out, so changing it asks what `/mute` asks.
wordFilter.patch("/", requirePermission(PermissionFlagsBits.ModerateMembers), async (context) => {
	const guild = guildOf(context);
	const patch = await parseBody(context, wordFilterPatch);
	const before = await readWordFilterSettings(guild);

	const saved = await applyWordFilterSettings(guild, patch, context.get("session")?.userId ?? null);
	await auditSettings(context, { action: "word-filter.update", summary: summarise(patch), before, after: saved });

	return context.json(saved);
});
