import { ECONOMY } from "@config/constants";
import { type EconomyAccount } from "@database/models/economy.schema";
import { type DailySend } from "@database/repositories/economyRepository";
import { questDay } from "@lib/economy/quests.util";

/** The day's limit a new account sends under, and what is left of it; null once it is old enough, or where the server set 0. */
export function dailySend(
	account: Partial<Pick<EconomyAccount, "createdAt" | "sent">>,
	limit: number,
	now = Date.now(),
): (DailySend & { left: number }) | null {
	if (limit === 0 || account.createdAt === undefined || now - account.createdAt.getTime() >= ECONOMY.newAccountMs)
		return null;

	const day = questDay(now);
	const sent = account.sent?.day === day ? account.sent.total : 0;
	return { day, limit, left: Math.max(0, limit - sent) };
}
