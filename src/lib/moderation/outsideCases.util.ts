import { AuditLogEvent, type Guild, type GuildAuditLogsEntry } from "discord.js";
import { SECOND_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { getCaseSettings } from "@database/repositories/caseRepository";
import { parseDuration } from "@lib/format/duration.util";
import { recordCase } from "@lib/moderation/caseActions.util";
import { type CaseAction, type ModCase } from "@testify/shared";

/** Bans, unbans, kicks and timeouts made in Discord itself, read from the audit log entry Discord sends as it writes it. */

export const NO_DISCORD_REASON = "No reason was given in Discord.";

export interface OutsideAction {
	action: Extract<CaseAction, "ban" | "unban" | "kick" | "timeout" | "untimeout">;
	userId: string;
	moderatorId: string;
	reason: string;
	durationMs: number | null;
}

type AuditEntry = Pick<GuildAuditLogsEntry, "action" | "executorId" | "targetId" | "reason" | "changes"> & {
	createdTimestamp: number;
};

const SIMPLE: Partial<Record<AuditLogEvent, OutsideAction["action"]>> = {
	[AuditLogEvent.MemberBanAdd]: "ban",
	[AuditLogEvent.MemberBanRemove]: "unban",
	[AuditLogEvent.MemberKick]: "kick",
};

function asTime(value: unknown): number | null {
	if (typeof value !== "string") return null;
	const time = Date.parse(value);
	return Number.isNaN(time) ? null : time;
}

/** A member update is a timeout only when it changed `communication_disabled_until`; anything else is not a case. */
function timeoutChange(entry: AuditEntry): Pick<OutsideAction, "action" | "durationMs"> | null {
	const change = entry.changes.find((each) => (each.key as string) === "communication_disabled_until");
	if (change === undefined) return null;

	const until = asTime(change.new);
	if (until !== null && until > entry.createdTimestamp) {
		return {
			action: "timeout",
			durationMs: Math.round((until - entry.createdTimestamp) / SECOND_MS) * SECOND_MS,
		};
	}

	const before = asTime(change.old);
	if (until === null && before !== null && before > entry.createdTimestamp) {
		return { action: "untimeout", durationMs: null };
	}
	return null;
}

const ASKED_BY = /\(by (\d{17,20})(?: for (\w{1,20}))?\)$/;

/** Another bot's audit reason can end in "(by <user id>)" or "(by <user id> for 7d)", naming who used it. */
export function creditAsker(action: OutsideAction): OutsideAction {
	const asked = ASKED_BY.exec(action.reason);
	if (asked === null) return action;

	const reason = action.reason.slice(0, asked.index).trim();
	return {
		...action,
		moderatorId: asked[1]!,
		reason: reason === "" ? NO_DISCORD_REASON : reason,
		durationMs: action.durationMs ?? (action.action === "ban" ? parseDuration(asked[2] ?? "") : null),
	};
}

/** Null for anything that is not a moderation action on a member, or one the bot made, which it has recorded itself. */
export function outsideActionOf(entry: AuditEntry, botId: string): OutsideAction | null {
	if (entry.executorId === null || entry.targetId === null || entry.executorId === botId) return null;

	const simple = SIMPLE[entry.action];
	const kind =
		simple === undefined
			? entry.action === AuditLogEvent.MemberUpdate
				? timeoutChange(entry)
				: null
			: { action: simple, durationMs: null };
	if (kind === null) return null;

	const reason = entry.reason?.trim() ?? "";
	return {
		...kind,
		userId: entry.targetId,
		moderatorId: entry.executorId,
		reason: reason === "" ? NO_DISCORD_REASON : reason,
	};
}

async function userOf(
	client: TestifyClient,
	userId: string,
): Promise<{ username: string; bot: boolean; known: boolean }> {
	const user = await client.users.fetch(userId).catch(() => null);
	return { username: user?.username ?? userId, bot: user?.bot ?? false, known: user !== null };
}

/** Records the entry as a case when it is one and the server has not turned this off. Never throws, like `recordCase`. */
export async function recordOutsideAction(
	client: TestifyClient,
	guild: Guild,
	entry: AuditEntry,
): Promise<ModCase | null> {
	const botId = client.user?.id;
	if (botId === undefined) return null;

	const found = outsideActionOf(entry, botId);
	if (found === null) return null;

	const settings = await getCaseSettings(guild.id).catch(() => null);
	if (settings?.outside === false) return null;

	const [user, executor] = await Promise.all([userOf(client, found.userId), userOf(client, found.moderatorId)]);

	// A person can type anything as their reason, so only a bot's may name someone else.
	const credited = executor.bot ? creditAsker(found) : found;
	const asker = credited.moderatorId === found.moderatorId ? null : await userOf(client, credited.moderatorId);
	const isPerson = asker !== null && asker.known && !asker.bot;

	// The bot stays on the case, because the name is only its word for who asked.
	const action = isPerson ? { ...credited, reason: `${credited.reason} (through ${executor.username})` } : found;
	const moderator = isPerson ? asker : executor;

	return recordCase(guild, {
		action: action.action,
		user: { id: action.userId, username: user.username },
		moderator: { id: action.moderatorId, name: moderator.username },
		reason: action.reason,
		durationMs: action.durationMs,
		source: "discord",
	});
}
