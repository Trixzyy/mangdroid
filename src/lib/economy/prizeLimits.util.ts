import { formatMesos } from "@lib/format/format.util";
import {
	LOTTERY_LIMITS,
	lotteryNeedsAdmin,
	type LotterySettings,
	TREASURE_LIMITS,
	treasureNeedsAdmin,
	type TreasureSettings,
} from "@testify/shared";

/** Both hand out money that comes from nowhere, so a large amount asks for the permission `/give` asks for. */

export function lotteryRefusal(
	before: LotterySettings,
	after: Pick<LotterySettings, "basePrizePool" | "frequency">,
	isAdmin: boolean,
): string | null {
	if (isAdmin || !lotteryNeedsAdmin(before, after)) return null;
	return `A starting pot above ${formatMesos(LOTTERY_LIMITS.openBasePool)} needs the Administrator permission.`;
}

export function treasureRefusal(before: TreasureSettings, after: TreasureSettings, isAdmin: boolean): string | null {
	if (isAdmin || !treasureNeedsAdmin(before, after)) return null;
	return `Drops above ${formatMesos(TREASURE_LIMITS.openAmount)} need the Administrator permission.`;
}
