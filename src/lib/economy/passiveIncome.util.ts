import { DAY_MS, ECONOMY, HOUR_MS } from "@config/constants";
import { type EconomyAccount } from "@database/models/economy.schema";
import { decayValue, findPet, petStatus } from "@lib/economy/pets.util";
import { earnsPassively } from "@lib/economy/rewards.util";
import { findBusiness, findHouse } from "@lib/economy/shop.util";
import { discordTime, formatNumber } from "@lib/format/format.util";
import { atRate } from "@testify/shared";

/** What an account earns each hour and from what, shared by the hourly payout and `/economy-info account`. */

export interface IncomeSource {
	kind: "house" | "business" | "pet";
	name: string;
	emoji: string;
	perHour: number;
	/** Set when a pet earns nothing this hour, naming its mood. */
	pausedBecause?: string;
}

export interface IncomeBreakdown {
	sources: IncomeSource[];
	perHour: number;
	perDay: number;
}

/** Any of these can be missing on a stored record, since Mongoose adds defaults only when it writes one. */
export type Earning = Partial<Pick<EconomyAccount, "house" | "businesses" | "pet">>;

/** A pet that is starving or miserable earns nothing until it is looked after. */
const NEGLECTED = new Set(["Starving", "Miserable"]);

function petSource(pet: NonNullable<Earning["pet"]>, now: number): IncomeSource | null {
	const species = pet.petId === null ? undefined : findPet(pet.petId);
	if (species === undefined || species.incomeBonus <= 0) return null;

	const status = petStatus(decayValue(pet.happiness, pet.lastWalked, now), decayValue(pet.hunger, pet.lastFed, now));
	const neglected = NEGLECTED.has(status.mood);
	return {
		kind: "pet",
		name: pet.name ?? species.name,
		emoji: pet.emoji ?? species.emoji,
		perHour: neglected ? 0 : species.incomeBonus,
		...(neglected ? { pausedBecause: status.mood.toLowerCase() } : {}),
	};
}

/** `passiveRate` is the server's, as a percentage of the bot's own rates. */
export function incomeOf(account: Earning, now: number = Date.now(), passiveRate = 100): IncomeBreakdown {
	const sources: IncomeSource[] = [];

	const house = account.house ?? null;
	const houseIncome = house === null ? 0 : (findHouse(house.houseId)?.income ?? 0);
	if (house !== null && houseIncome > 0) {
		sources.push({ kind: "house", name: house.name, emoji: house.emoji, perHour: houseIncome });
	}

	for (const business of account.businesses ?? []) {
		const income = findBusiness(business.businessId)?.income ?? 0;
		if (income > 0) sources.push({ kind: "business", name: business.name, emoji: business.emoji, perHour: income });
	}

	const pet = account.pet ?? null;
	const fromPet = pet === null ? null : petSource(pet, now);
	if (fromPet !== null) sources.push(fromPet);

	const scaled = sources.map((source) => ({ ...source, perHour: atRate(source.perHour, passiveRate) }));
	const perHour = scaled.reduce((sum, source) => sum + source.perHour, 0);
	return { sources: scaled, perHour, perDay: perHour * (DAY_MS / HOUR_MS) };
}

/** Payouts happen on the clock's hour, so a restart never pushes one back or pays one twice. */
export function payoutHour(now: number = Date.now()): number {
	return Math.floor(now / HOUR_MS);
}

/** Null while this hour's payout is still to be made, which the job does within a minute of the hour. */
export function nextPayoutAt(paidHour: number | undefined, now: number = Date.now()): Date | null {
	const hour = payoutHour(now);
	return paidHour !== undefined && paidHour >= hour ? new Date((hour + 1) * HOUR_MS) : null;
}

/** Per hour, per day, by source, and when it next lands in the bank, which needs an economy command in the last day. */
export function incomeText(
	account: Earning & { incomeHour?: number; lastActive?: Date | null },
	now: number = Date.now(),
	passiveRate = 100,
): string {
	const income = incomeOf(account, now, passiveRate);
	if (income.sources.length === 0) {
		return "None yet. A house, a business or a pet from the shop pays into the bank every hour.";
	}

	const lines = income.sources.map((source) =>
		source.pausedBecause === undefined
			? `${source.emoji} ${source.name} · **${formatNumber(source.perHour)}**/hour`
			: `${source.emoji} ${source.name} · nothing while ${source.pausedBecause}. Feed and walk it to start again.`,
	);
	lines.push(`**${formatNumber(income.perHour)}** an hour · **${formatNumber(income.perDay)}** a day, into the bank`);
	if (!earnsPassively(account.lastActive, now)) {
		lines.push("Paused: income lands for a day after your last economy command, so it starts again as you play.");
		return lines.join("\n");
	}
	const next = nextPayoutAt(account.incomeHour, now);
	const until = (account.lastActive?.getTime() ?? now) + ECONOMY.passiveWindowMs;
	lines.push(
		next === null ? "Next payout: due now" : `Next payout: ${discordTime(next, "R")}`,
		`Keeps paying until ${discordTime(until, "R")} unless you play again before then.`,
	);
	return lines.join("\n");
}
