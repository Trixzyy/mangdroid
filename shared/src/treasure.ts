import { z } from "zod";
import { type Problem, problem } from "./problems";

export const TREASURE_LIMITS = {
	minMessages: 5,
	maxMessages: 1_000,
	minAmount: 1,
	maxAmount: 100_000,
	/** Above this the largest drop asks for Administrator, as `/give` does, since it is money from nowhere. */
	openAmount: 5_000,
	minCooldownMinutes: 1,
	maxCooldownMinutes: 1_440,
} as const;

export const TREASURE_DEFAULTS = {
	minMessages: 15,
	maxMessages: 50,
	minAmount: 10,
	maxAmount: 500,
	cooldownMs: 300_000,
} as const;

export interface TreasureSettings {
	enabled: boolean;
	minMessages: number;
	maxMessages: number;
	minAmount: number;
	maxAmount: number;
	cooldownMs: number;
	/** False while the guild has no record, so the page can say the numbers shown are only defaults. */
	configured: boolean;
}

const messages = z.coerce.number().int().min(TREASURE_LIMITS.minMessages).max(TREASURE_LIMITS.maxMessages);
const amount = z.coerce.number().int().min(TREASURE_LIMITS.minAmount).max(TREASURE_LIMITS.maxAmount);

export const treasurePatch = z
	.object({
		enabled: z.boolean(),
		minMessages: messages,
		maxMessages: messages,
		minAmount: amount,
		maxAmount: amount,
		cooldownMs: z.coerce
			.number()
			.int()
			.min(TREASURE_LIMITS.minCooldownMinutes * 60_000)
			.max(TREASURE_LIMITS.maxCooldownMinutes * 60_000),
	})
	.partial();

export type TreasurePatch = z.infer<typeof treasurePatch>;

type DropRate = Pick<TreasureSettings, "minMessages" | "maxMessages" | "minAmount" | "maxAmount" | "cooldownMs">;

/** Whether a change makes drops above the open limit larger, or makes them fall more often. */
export function treasureNeedsAdmin(before: DropRate, after: DropRate): boolean {
	if (after.maxAmount <= TREASURE_LIMITS.openAmount) return false;
	return (
		after.maxAmount > before.maxAmount ||
		after.minAmount > before.minAmount ||
		after.minMessages < before.minMessages ||
		after.maxMessages < before.maxMessages ||
		after.cooldownMs < before.cooldownMs
	);
}

/** The pair rules, checked against the merged record because a patch can carry one half of a pair. */
export function treasureProblem(
	settings: Pick<TreasureSettings, "minMessages" | "maxMessages" | "minAmount" | "maxAmount">,
): Problem | null {
	if (settings.minMessages > settings.maxMessages) return problem("treasure.messageRange");
	if (settings.minAmount > settings.maxAmount) return problem("treasure.amountRange");

	return null;
}
