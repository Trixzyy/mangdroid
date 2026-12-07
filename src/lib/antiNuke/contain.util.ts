import { type Guild, type GuildMember, type PermissionsString } from "discord.js";
import { DAY_MS } from "@config/constants";
import { botName } from "@core/brand";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { type Observed } from "@lib/antiNuke/watchdog.util";
import { recordCase } from "@lib/moderation/caseActions.util";
import { auditReason } from "@lib/moderation/moderationActions.util";
import { type AntiNukeSettings, DANGEROUS_PERMISSIONS, TIER_THRESHOLDS } from "@testify/shared";

const DANGEROUS = DANGEROUS_PERMISSIONS as readonly PermissionsString[];
const STRICT_TIMEOUT_MS = 28 * DAY_MS;

/** What containment did and what it could not, in words for the alert. */
export interface Containment {
	done: string[];
	problems: string[];
}

function holdsDanger(member: GuildMember): boolean {
	return member.permissions.any([...DANGEROUS]);
}

async function revertGrant(guild: Guild, seen: Observed, reason: string, result: Containment): Promise<void> {
	if (seen.grant === undefined) return;
	const role = guild.roles.cache.get(seen.grant.roleId);
	if (role === undefined) return;
	if (!role.editable) {
		result.problems.push(
			`I could not take ${seen.grant.permissions.join(", ")} back off ${role.name}: it sits above me.`,
		);
		return;
	}
	await role.setPermissions(role.permissions.remove(seen.grant.permissions as PermissionsString[]), reason);
	result.done.push(`Took ${seen.grant.permissions.join(", ")} back off the ${role.name} role.`);
}

async function stripRoles(member: GuildMember, reason: string, result: Containment): Promise<void> {
	const dangerous = member.roles.cache.filter(
		(role) => role.id !== member.guild.id && (member.user.bot || role.permissions.any([...DANGEROUS])),
	);
	const removable = dangerous.filter((role) => role.editable);
	if (removable.size > 0) {
		await member.roles.remove([...removable.keys()], reason);
		result.done.push(
			`Removed ${String(removable.size)} role${removable.size === 1 ? "" : "s"} that could do it again.`,
		);
	}
	const kept = dangerous.filter((role) => !role.editable && !role.managed);
	if (kept.size > 0) result.problems.push(`${String(kept.size)} of their roles sit above mine, so I left them.`);
}

/** Takes away what let somebody do it, never more: their dangerous roles, a bot itself, and on Strict a timeout. */
export async function contain(
	guild: Guild,
	seen: Observed,
	settings: AntiNukeSettings,
	why = `${seen.detail} too fast`,
): Promise<Containment> {
	const result: Containment = { done: [], problems: [] };
	const reason = auditReason(`Anti-nuke: ${why}`);

	try {
		await revertGrant(guild, seen, reason, result);

		const member = await guild.members.fetch(seen.executorId).catch(() => null);
		if (member === null) {
			result.problems.push("They are no longer in the server.");
			return result;
		}
		if (!member.manageable) {
			result.problems.push("Their highest role is at or above mine, so I could not touch them.");
			return result;
		}

		await stripRoles(member, reason, result);

		if (member.user.bot && holdsDanger(member)) {
			if (member.kickable) {
				await member.kick(reason);
				result.done.push("Removed the bot from the server.");
			} else {
				result.problems.push("The bot keeps its permissions through its own role, and I could not remove it.");
			}
		} else if (!member.user.bot && TIER_THRESHOLDS[settings.tier].timeOut) {
			if (member.moderatable) {
				await member.timeout(STRICT_TIMEOUT_MS, reason);
				result.done.push("Timed them out for 28 days.");
			} else {
				result.problems.push("I could not time them out.");
			}
		}

		if (result.done.length > 0) {
			await recordCase(guild, {
				action: "contain",
				user: { id: member.id, username: member.user.username },
				moderator: { id: guild.client.user.id, name: botName() },
				reason: `${why}. ${result.done.join(" ")}`,
				source: "anti-nuke",
			});
		}
	} catch (error) {
		result.problems.push("Discord refused part of it.");
		(guild.client as TestifyClient).logger.warn(
			{ err: toError(error), guildId: guild.id },
			"[ANTI_NUKE] Containment failed partway. Check the bot's role sits high and holds Manage Roles.",
		);
	}
	return result;
}
