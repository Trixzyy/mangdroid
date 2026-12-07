import { type TestifyClient } from "@core/client";
import { refundRetiredCasino } from "@database/repositories/retiredCasinoRepository";

/** Runs once at start-up: the casino was removed, so any stake it was still holding goes back to its player. */
export async function refundCasino(client: TestifyClient): Promise<void> {
	const refunds = await refundRetiredCasino();
	if (refunds.hands === 0 && refunds.rounds === 0) return;
	client.logger.info(refunds, "[CASINO] Refunded the stakes the removed casino was still holding.");
}
