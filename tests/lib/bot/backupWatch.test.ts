import { describeWithMongo } from "../../helpers/mongo";
import { HOUR_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { type BackupRecord, BackupRecords } from "@database/models/backupRecord.schema";
import { LATE_AFTER_MS, readBackup, warnAboutBackups } from "@lib/bot/backupWatch.util";

const NOW = Date.parse("2026-12-24T12:00:00Z");

const record = (overrides: Partial<BackupRecord> = {}): BackupRecord => ({
	key: "latest",
	at: new Date(NOW - HOUR_MS),
	problem: null,
	lastGoodAt: new Date(NOW - HOUR_MS),
	bytes: 1,
	tested: true,
	copiedAway: true,
	warnedAt: null,
	...overrides,
});

describe("how the backups are doing", () => {
	it("says nothing about a hosted database that was never backed up from here", () => {
		expect(readBackup(null, false, NOW)).toBeNull();
	});

	it("says there is none yet for a database on the owner's own machine", () => {
		expect(readBackup(null, true, NOW)?.state).toBe("never");
	});

	it("tells a good one from one that failed and one that stopped", () => {
		expect(readBackup(record(), true, NOW)?.state).toBe("good");
		expect(readBackup(record({ problem: "disk full" }), true, NOW)?.state).toBe("failed");
		expect(readBackup(record({ lastGoodAt: new Date(NOW - LATE_AFTER_MS - 1) }), true, NOW)?.state).toBe("late");
		expect(readBackup(record({ lastGoodAt: null, problem: "x" }), true, NOW)?.state).toBe("late");
	});
});

describeWithMongo("telling the owners that backups have stopped", () => {
	function bot(sent: string[], refuse: string[] = []): TestifyClient {
		return {
			env: { DISCORD_OWNER_IDS: ["1", "2"] },
			logger: { warn: () => undefined },
			users: {
				fetch: (id: string) =>
					Promise.resolve({
						send: () => {
							if (refuse.includes(id)) return Promise.reject(new Error("closed"));
							sent.push(id);
							return Promise.resolve();
						},
					}),
			},
		} as unknown as TestifyClient;
	}

	it("tells each of them once a day, even with one who takes no messages", async () => {
		await BackupRecords.create(record({ lastGoodAt: new Date(NOW - LATE_AFTER_MS - 1) }));
		const sent: string[] = [];

		await warnAboutBackups(bot(sent, ["1"]), NOW);
		await warnAboutBackups(bot(sent), NOW + HOUR_MS);
		expect(sent).toEqual(["2"]);

		await warnAboutBackups(bot(sent), NOW + 25 * HOUR_MS);
		expect(sent).toEqual(["2", "1", "2"]);
	});

	it("stays quiet while they work, and where nobody set any up", async () => {
		const sent: string[] = [];
		await warnAboutBackups(bot(sent), NOW);
		await BackupRecords.create(record());
		await warnAboutBackups(bot(sent), NOW);
		expect(sent).toEqual([]);
	});
});
