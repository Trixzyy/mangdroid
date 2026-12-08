import { ECONOMY } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { incomeEarners, payHourlyIncome } from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { incomeOf, payoutHour } from "@lib/economy";

/** The clock hour the last full pass finished, so a pass runs once an hour however often the job is asked. */
let passedHour: number | null = null;

/** Pays each house, business and looked-after pet its hourly income at the server's rate, once per clock hour. */
export async function payPassiveIncome(client: TestifyClient, now: number = Date.now()): Promise<void> {
	const hour = payoutHour(now);
	if (passedHour === hour) return;

	let paid = 0;
	let total = 0;
	let failed = 0;
	for await (const account of incomeEarners(hour, new Date(now - ECONOMY.passiveWindowMs))) {
		// A record the pass cannot read is skipped, so it never stops every account after it from being paid.
		let amount: number;
		try {
			const tuning = await getTuning(account.guildId);
			amount = incomeOf(account, now, tuning.passiveRate, tuning.petStrength).perHour;
		} catch (error) {
			failed += 1;
			if (failed === 1) {
				client.logger.warn(
					{ err: toError(error), guildId: account.guildId, userId: account.userId },
					"[INCOME] An account's record could not be read, so it was skipped this hour. The rest were paid.",
				);
			}
			continue;
		}
		// An account earning nothing this hour is still marked, so the next pass does not read it again.
		if (await payHourlyIncome(account.guildId, account.userId, account.incomeHour, hour, amount)) {
			if (amount > 0) paid += 1;
			total += amount;
		}
	}
	passedHour = hour;

	if (paid > 0) client.logger.debug({ accounts: paid, total }, "[INCOME] Paid passive income.");
	if (failed > 1) client.logger.warn({ failed }, "[INCOME] More than one account record could not be read this hour.");
}

export function resetIncomePass(): void {
	passedHour = null;
}
