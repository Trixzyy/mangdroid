import { DAY_MS, HOUR_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { databaseConnected } from "@database/connectionState.util";
import { type BackupRecord } from "@database/models/backupRecord.schema";
import { claimBackupWarning, latestBackup } from "@database/repositories/backupRecordRepository";
import { warningEmbed } from "@lib/discord/embeds.util";
import { type BackupStatus } from "@testify/shared";

/** A nightly backup that missed one night, with half a day to spare before it is worth waking anybody for. */
export const LATE_AFTER_MS = 36 * HOUR_MS;

export function readBackup(record: BackupRecord | null, ownMachine: boolean, now = Date.now()): BackupStatus | null {
	if (record === null) {
		return ownMachine ? { state: "never", lastGoodAt: null, tested: false, copiedAway: false, problem: null } : null;
	}

	const late = record.lastGoodAt === null || now - record.lastGoodAt.getTime() > LATE_AFTER_MS;
	return {
		state: late ? "late" : record.problem === null ? "good" : "failed",
		lastGoodAt: record.lastGoodAt?.toISOString() ?? null,
		tested: record.tested,
		copiedAway: record.copiedAway,
		problem: record.problem,
	};
}

export async function backupStatus(client: TestifyClient): Promise<BackupStatus | null> {
	if (!databaseConnected()) return null;
	return readBackup(await latestBackup(), !client.env.MONGODB_URI.startsWith("mongodb+srv://"));
}

/** Tells the owners once a day while backups have stopped. A database that has never had one is left to the dashboard. */
export async function warnAboutBackups(client: TestifyClient, now = Date.now()): Promise<void> {
	const record = await latestBackup();
	const status = readBackup(record, false, now);
	if (record === null || status?.state !== "late") return;
	if (!(await claimBackupWarning(new Date(now - DAY_MS), new Date(now)))) return;

	const last =
		record.lastGoodAt === null
			? "There has never been one that worked."
			: `The last one that worked was <t:${String(Math.floor(record.lastGoodAt.getTime() / 1000))}:R>.`;
	const why = record.problem === null ? "" : `\nThe last try said: ${record.problem}`;
	const message = warningEmbed(
		`**The database is not being backed up.** ${last}${why}\n\nRun \`npm run db:backup\` on the bot's machine to see what is wrong.`,
	);

	await Promise.all(
		client.env.DISCORD_OWNER_IDS.map(async (id) => {
			try {
				await (await client.users.fetch(id)).send({ embeds: [message], allowedMentions: { parse: [] } });
			} catch (error) {
				client.logger.warn({ err: toError(error) }, "[BACKUPS] An owner could not be told that backups have stopped.");
			}
		}),
	);
}
