import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { writeWaitingTotals } from "@database/repositories/moneyRepository";

/**
 * Adds what accounts did since the last pass to each server's anonymous daily records, and finishes any payment or
 * closing a crash cut short. One that fails stays on its account and is tried again.
 */
export async function writeEconomyTotals(client: TestifyClient): Promise<void> {
	const { failed } = await writeWaitingTotals();
	const [first] = failed;
	if (first === undefined) return;
	client.logger.warn(
		{ err: toError(first.error), guildId: first.guildId, failed: failed.length },
		"[ECONOMY] Some accounts' totals could not be written yet. They are kept and tried again.",
	);
}
