import { z } from "zod";

/** Percentages a server may set its pay or XP to; 100 is the bot's own rate. */
export const TUNING_RATES = [25, 50, 75, 100, 125, 150, 200, 300] as const;

/** Seconds between two messages that each earn XP. */
export const XP_COOLDOWN_SECONDS = [15, 30, 60, 120, 300] as const;

export const TUNING_LIMITS = { maxStartingWallet: 100_000, maxNewAccountSend: 10_000_000 } as const;

export type TuningRate = (typeof TUNING_RATES)[number];

export type XpCooldown = (typeof XP_COOLDOWN_SECONDS)[number];

/** How a server's economy and levelling differ from the bot's own numbers. */
export interface ServerTuning {
	payRate: TuningRate;
	startingWallet: number;
	robbing: boolean;
	xpRate: TuningRate;
	xpCooldownSeconds: XpCooldown;
	/** How long every economy cooldown lasts, as a share of the bot's own: 50 is twice as fast. */
	paceRate: TuningRate;
	/** Houses, businesses and pet allowances. */
	passiveRate: TuningRate;
	/** What a catch, a hunt or a scouting trip is worth. */
	gatherRate: TuningRate;
	/** The size of every pet boost, perk, heist bonus and allowance. */
	petStrength: TuningRate;
	/** What daily quests and achievements pay. */
	questRate: TuningRate;
	/** Whether members can put bounties on each other and raid a target's bank; robbing must be on as well. */
	bounties: boolean;
	/** Mesos an account can send with `/transfer` a day in its first week; 0 is no limit. */
	newAccountSend: number;
}

/** The bot's own numbers, which a server with no record plays by. */
export const DEFAULT_TUNING: ServerTuning = {
	payRate: 100,
	startingWallet: 500,
	robbing: true,
	xpRate: 100,
	xpCooldownSeconds: 60,
	paceRate: 100,
	passiveRate: 100,
	gatherRate: 100,
	petStrength: 100,
	questRate: 100,
	bounties: true,
	newAccountSend: 100_000,
};

const rate = z.union(TUNING_RATES.map((value) => z.literal(value)));
const cooldown = z.union(XP_COOLDOWN_SECONDS.map((value) => z.literal(value)));

export const tuningPatch = z
	.object({
		payRate: rate.optional(),
		startingWallet: z.number().int().min(0).max(TUNING_LIMITS.maxStartingWallet).optional(),
		robbing: z.boolean().optional(),
		xpRate: rate.optional(),
		xpCooldownSeconds: cooldown.optional(),
		paceRate: rate.optional(),
		passiveRate: rate.optional(),
		gatherRate: rate.optional(),
		petStrength: rate.optional(),
		questRate: rate.optional(),
		bounties: z.boolean().optional(),
		newAccountSend: z.number().int().min(0).max(TUNING_LIMITS.maxNewAccountSend).optional(),
	})
	.refine((patch) => Object.values(patch).some((value) => value !== undefined), "nothing to change");

export type TuningPatch = z.infer<typeof tuningPatch>;

/** Reads a stored record back, so a value no list offers, or one from a hand-edited record, becomes the default. */
export function tuningOf(stored: Partial<Record<keyof ServerTuning, unknown>> | null): ServerTuning {
	const pick = <T extends number>(list: readonly T[], value: unknown, fallback: T): T =>
		list.find((choice) => choice === value) ?? fallback;
	const amount = (value: unknown, max: number, fallback: number): number =>
		typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= max ? value : fallback;

	return {
		payRate: pick(TUNING_RATES, stored?.payRate, DEFAULT_TUNING.payRate),
		startingWallet: amount(stored?.startingWallet, TUNING_LIMITS.maxStartingWallet, DEFAULT_TUNING.startingWallet),
		robbing: typeof stored?.robbing === "boolean" ? stored.robbing : DEFAULT_TUNING.robbing,
		xpRate: pick(TUNING_RATES, stored?.xpRate, DEFAULT_TUNING.xpRate),
		xpCooldownSeconds: pick(XP_COOLDOWN_SECONDS, stored?.xpCooldownSeconds, DEFAULT_TUNING.xpCooldownSeconds),
		paceRate: pick(TUNING_RATES, stored?.paceRate, DEFAULT_TUNING.paceRate),
		passiveRate: pick(TUNING_RATES, stored?.passiveRate, DEFAULT_TUNING.passiveRate),
		gatherRate: pick(TUNING_RATES, stored?.gatherRate, DEFAULT_TUNING.gatherRate),
		petStrength: pick(TUNING_RATES, stored?.petStrength, DEFAULT_TUNING.petStrength),
		questRate: pick(TUNING_RATES, stored?.questRate, DEFAULT_TUNING.questRate),
		bounties: typeof stored?.bounties === "boolean" ? stored.bounties : DEFAULT_TUNING.bounties,
		newAccountSend: amount(stored?.newAccountSend, TUNING_LIMITS.maxNewAccountSend, DEFAULT_TUNING.newAccountSend),
	};
}

/** An amount at a server's rate, never less than one when there was anything to scale. */
export function atRate(amount: number, rate: number): number {
	if (amount <= 0) return amount;
	return Math.max(1, Math.round((amount * rate) / 100));
}

/** A cooldown at a server's pace, in milliseconds. */
export function atPace(ms: number, paceRate: number): number {
	return Math.round((ms * paceRate) / 100);
}
