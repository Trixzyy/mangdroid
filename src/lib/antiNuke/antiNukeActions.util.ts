import { type Guild, type GuildAuditLogsEntry, type MessageCreateOptions } from "discord.js";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { readAntiNuke } from "@lib/antiNuke/antiNukeSettings.util";
import { contain, type Containment } from "@lib/antiNuke/contain.util";
import { classify, type Observed, Watch } from "@lib/antiNuke/watchdog.util";
import { embed } from "@lib/discord/embeds.util";
import { type CaseInput } from "@lib/moderation/caseActions.util";
import { ANTI_NUKE_LIMITS, type AntiNukeSettings } from "@testify/shared";

const watch = new Watch();

export function clearAntiNukeWatch(): void {
	watch.clear();
}

/** Who did it, as far as what the watchdog may do about them goes. */
export type Standing = "owner" | "trusted" | "anyone";

async function standingOf(guild: Guild, userId: string, settings: AntiNukeSettings): Promise<Standing> {
	if (guild.ownerId === userId) return "owner";
	if (settings.trustedUserIds.includes(userId)) return "trusted";
	if (settings.trustedRoleIds.length === 0) return "anyone";
	const member = await guild.members.fetch(userId).catch(() => null);
	return member?.roles.cache.some((role) => settings.trustedRoleIds.includes(role.id)) === true ? "trusted" : "anyone";
}

const LEFT_ALONE: Record<Exclude<Standing, "anyone">, string> = {
	owner: "They own the server, so I only tell you.",
	trusted: "They are on the watchdog's trusted list, so I only tell you.",
};

/** The alert, to the chosen channel and the owner alike; it names people and pings nobody. */
export function antiNukeAlert(
	seen: Observed,
	name: string,
	count: number,
	standing: Standing,
	result: Containment | null,
): MessageCreateOptions {
	const what =
		seen.kind === "instant"
			? `**${name}** ${seen.detail}.`
			: `**${name}** ${seen.detail} ${String(count)} times in ${String(ANTI_NUKE_LIMITS.windowMinutes)} minutes.`;

	const lines =
		standing !== "anyone"
			? [LEFT_ALONE[standing]]
			: result === null
				? ["On this server's strictness I only tell you about this, without acting."]
				: [
						...result.done.map((line) => `✅ ${line}`),
						...result.problems.map((line) => `⚠️ ${line}`),
						...(result.done.length === 0 && result.problems.length === 0 ? ["Nothing needed taking away."] : []),
					];

	return {
		embeds: [
			embed({
				category: "moderation",
				title: "🛡️ Anti-nuke",
				description: `${what}\n<@${seen.executorId}> (\`${seen.executorId}\`)\n\n${lines.join("\n")}`,
				fields: [
					{
						name: "If this was expected",
						value:
							"Give their roles back in **Server Settings → Members**, and add them to the trusted list with `/staff` → Anti-nuke.",
					},
				],
			}),
		],
		allowedMentions: { parse: [] },
	};
}

async function tell(client: TestifyClient, guild: Guild, settings: AntiNukeSettings, message: MessageCreateOptions) {
	const warn = (error: unknown) => {
		client.logger.warn({ err: toError(error), guildId: guild.id }, "[ANTI_NUKE] Could not deliver an alert");
	};

	if (settings.alertChannelId !== null) {
		const channel = await guild.channels.fetch(settings.alertChannelId).catch(() => null);
		if (channel?.isSendable() === true) await channel.send(message).catch(warn);
	}
	const owner = await guild.fetchOwner().catch(() => null);
	if (owner !== null && !owner.user.bot) await owner.send(message).catch(() => undefined);
}

/** One watched action: count it, and at the line contain whoever did it and tell the server. */
export async function respond(
	client: TestifyClient,
	guild: Guild,
	seen: Observed,
	now: number = Date.now(),
	watcher: Watch = watch,
): Promise<void> {
	if (seen.executorId === client.user?.id) return;

	try {
		const settings = await readAntiNuke(guild.id);
		if (!settings.enabled) return;

		const verdict = watcher.judge(guild.id, seen, settings, now);
		if (verdict.kind !== "trip") return;

		const standing = await standingOf(guild, seen.executorId, settings);
		const result = verdict.contain && standing === "anyone" ? await contain(guild, seen, settings) : null;
		const name = (await client.users.fetch(seen.executorId).catch(() => null))?.username ?? seen.executorId;

		client.logger.warn(
			{ guildId: guild.id, userId: seen.executorId, kind: seen.kind, standing },
			"[ANTI_NUKE] The watchdog tripped.",
		);
		await tell(client, guild, settings, antiNukeAlert(seen, name, verdict.count, standing, result));
	} catch (error) {
		client.logger.warn({ err: toError(error), guildId: guild.id }, "[ANTI_NUKE] Could not judge an action");
	}
}

export async function watchAuditEntry(
	client: TestifyClient,
	guild: Guild,
	entry: Pick<GuildAuditLogsEntry, "action" | "executorId" | "targetId" | "changes">,
): Promise<void> {
	const seen = classify(entry);
	if (seen !== null) await respond(client, guild, seen);
}

const CASE_KINDS: Partial<Record<CaseInput["action"], string>> = {
	ban: "banned a member",
	softban: "banned a member",
	kick: "removed a member",
};

/** A removal made through the bot shows in the audit log as the bot's, so the case says who really asked for it. */
export function observeCase(client: TestifyClient, guild: Guild, input: CaseInput): void {
	const detail = CASE_KINDS[input.action];
	if (detail === undefined || (input.source ?? "bot") !== "bot") return;
	if (input.moderator.id === client.user?.id) return;
	void respond(client, guild, { executorId: input.moderator.id, kind: "removals", detail });
}
