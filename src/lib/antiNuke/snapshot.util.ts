import { type Guild } from "discord.js";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { saveSnapshot, type StoredSnapshot } from "@database/repositories/antiNukeIncidentRepository";
import { readAntiNuke } from "@lib/antiNuke/antiNukeSettings.util";
import { ANTI_NUKE_LIMITS } from "@testify/shared";

/** A server this small is fetched whole each time; a bigger one is read from what the gateway already sent. */
const FETCH_UP_TO = 1_000;

/** Who holds each role and where each channel sits, read from the cache alone. */
export function snapshotOf(guild: Guild): Pick<StoredSnapshot, "holders" | "channels"> {
	const holders = [...guild.roles.cache.values()]
		.filter((role) => role.id !== guild.id && !role.managed)
		.map((role) => ({
			roleId: role.id,
			memberIds: [...role.members.keys()].slice(0, ANTI_NUKE_LIMITS.snapshotMembersPerRole),
		}));
	const channels = [...guild.channels.cache.values()]
		.filter((channel) => !channel.isThread())
		.map((channel) => ({
			channelId: channel.id,
			position: "rawPosition" in channel ? channel.rawPosition : 0,
			parentId: channel.parentId,
		}));
	return { holders, channels };
}

/** Refreshes every watched server's snapshot, one at a time; a server under attack keeps its older one. */
export async function takeAntiNukeSnapshots(client: TestifyClient): Promise<void> {
	for (const guild of client.guilds.cache.values()) {
		try {
			if (!(await readAntiNuke(guild.id)).enabled) continue;
			if (guild.memberCount <= FETCH_UP_TO) await guild.members.fetch();
			await saveSnapshot(guild.id, snapshotOf(guild));
		} catch (error) {
			client.logger.debug({ err: toError(error), guildId: guild.id }, "[ANTI_NUKE] Could not take a snapshot.");
		}
	}
}
