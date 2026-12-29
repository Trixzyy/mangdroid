import { INTERVALS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { writeWaitingTotals } from "@database/repositories/moneyRepository";
import { takeEconomySnapshots } from "@jobs/economySnapshot.util";

let countAt = 0;

/**
 * Adds what accounts and everything else holding money did since the last pass to each server's anonymous daily
 * records, and finishes any payment or closing a crash cut short. One that fails stays as it is and is tried again.
 */
export async function writeEconomyTotals(client: TestifyClient, now: number = Date.now()): Promise<void> {
	const { failed } = await writeWaitingTotals();
	const [first] = failed;
	if (first !== undefined) {
		client.logger.warn(
			{ err: toError(first.error), guildId: first.guildId, failed: failed.length },
			"[ECONOMY] Some totals could not be written yet. They are kept and tried again.",
		);
	}
	// In the same job, so the writer is never moving totals while a server is being counted.
	if (now < countAt) return;
	countAt = now + INTERVALS.economySnapshotMs;
	await takeEconomySnapshots(client, now);
}
