import { UserFacingError } from "@core/errors";
import { type EconomyAccount } from "@database/models/economy.schema";
import { closeAccount, findAccount } from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { closableAt } from "@lib/economy/closeAccount.util";
import { discordTime } from "@lib/format/format.util";

/** The account as it stands, or a refusal when there is none or it is too early to close it. */
export async function requireClosable(guildId: string, userId: string, now = Date.now()): Promise<EconomyAccount> {
	const account = await findAccount(guildId, userId);
	if (account === null) throw new UserFacingError("You do not have an account here.");

	const readyAt = closableAt(account, await getTuning(guildId));
	if (now < readyAt) {
		throw new UserFacingError(
			`You can close this account ${discordTime(readyAt, "R")}. An account stays open for a day, and until all its cooldowns have run.`,
		);
	}
	return account;
}

export async function closeOwnAccount(guildId: string, userId: string): Promise<void> {
	const account = await requireClosable(guildId, userId);
	if (!(await closeAccount(account))) {
		throw new UserFacingError("Your account changed while it was being closed, so it is still open. Try again.");
	}
}
