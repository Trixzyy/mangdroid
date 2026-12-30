import { DAY_MS, HOUR_MS } from "@config/constants";
import { type EconomyAccount } from "@database/models/economy.schema";
import { petEffects } from "@lib/economy/petEffects.util";
import { petLook, petMeters, petStatus } from "@lib/economy/pets.util";
import { prestiged } from "@lib/economy/quests.util";
import { findBusiness, findHouse } from "@lib/economy/shop.util";
import { atRate } from "@testify/shared";

/** What an account earns each hour and from what, shared by the hourly payout and `/economy stats`. */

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
export type Earning = Partial<Pick<EconomyAccount, "house" | "businesses" | "pet" | "prestige">>;

/** An epic or legendary pet's allowance, which fades with neglect like every other effect. */
function petSource(pet: NonNullable<Earning["pet"]>, now: number, petStrength: number): IncomeSource | null {
	const effects = petEffects(pet, now, petStrength);
	if (effects === null || effects.species.allowance <= 0) return null;

	const look = petLook(pet);
	const meters = petMeters(pet, now);
	const status = petStatus(meters.happiness, meters.hunger);
	return {
		kind: "pet",
		name: look.name,
		emoji: look.emoji,
		perHour: effects.allowance,
		...(effects.allowance <= 0 ? { pausedBecause: status.mood.toLowerCase() } : {}),
	};
}

/** What a house or business pays an hour, at the server's rate and with its owner's prestige. */
export function propertyIncome(income: number, passiveRate: number, prestige: number | undefined): number {
	return prestiged(atRate(income, passiveRate), prestige);
}

/** `passiveRate` and `petStrength` are the server's, as percentages of the bot's own rates. */
export function incomeOf(
	account: Earning,
	now: number = Date.now(),
	passiveRate = 100,
	petStrength = 100,
): IncomeBreakdown {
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
	const fromPet = pet === null ? null : petSource(pet, now, petStrength);
	if (fromPet !== null) sources.push(fromPet);

	const scaled = sources.map((source) => ({
		...source,
		perHour:
			source.kind === "pet"
				? atRate(source.perHour, passiveRate)
				: propertyIncome(source.perHour, passiveRate, account.prestige),
	}));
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
