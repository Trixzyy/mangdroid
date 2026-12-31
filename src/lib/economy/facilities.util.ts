import { DAY_MS, FACILITIES, MINUTE_MS } from "@config/constants";
import { type Business, type EconomyAccount } from "@database/models/economy.schema";

/**
 * What a business can be improved with, twice. A level is kept on the business itself, so it goes when the business is sold or
 * given up in a prestige, and nothing of its price comes back.
 */

export type FacilityOwner = keyof typeof FACILITIES;

interface Facility {
	name: string;
	/** What each level does, in the words its page uses. */
	does: readonly [string, string];
	/** Who it is for, said before it is bought. */
	honest: string;
}

const percent = (share: number): string => `${String(Math.round(share * 100))}%`;
const [coffee, supermarket] = [FACILITIES.coffee_shop, FACILITIES.supermarket];

export const FACILITY_TEXT: Readonly<Record<FacilityOwner, Facility>> = {
	coffee_shop: {
		name: "Coffee break",
		does: [
			`Once a day, start a shift up to ${String(coffee.minutes[0])} minutes early`,
			`Once a day, start a shift up to ${String(coffee.minutes[1])} minutes early`,
		],
		honest: "It only helps if you work several times a day. Somebody who works once a day gains nothing",
	},
	supermarket: {
		name: "Staff discount",
		does: [
			`${percent(supermarket.off[0])} off everything in the shop's Items`,
			`${percent(supermarket.off[1])} off everything in the shop's Items`,
		],
		honest: "Pets, houses, jobs, looks and roles cost the same as before",
	},
	restaurant: {
		name: "Pet kitchen",
		does: ["Food for your pet at half price", "Food for your pet, free"],
		honest: "This is for convenience. It saves less than it costs",
	},
	tech_company: {
		name: "Quest desk",
		does: ["Swap one daily quest a day", "Swap two daily quests a day"],
		honest: "This is for convenience, and only for quests you have not started. It saves less than it costs",
	},
};

export function hasFacility(businessId: string): businessId is FacilityOwner {
	return businessId in FACILITIES;
}

type Owned = Pick<Business, "businessId" | "facility">;

const levelOf = (business: Owned | undefined): number => Math.min(2, Math.max(0, business?.facility ?? 0));

/** How far somebody has improved a business: 0 for not at all, or for not owning it. */
export function facilityLevel(businesses: readonly Owned[] | undefined, businessId: FacilityOwner): number {
	return levelOf((businesses ?? []).find((business) => business.businessId === businessId));
}

/** The next level and its price, or nothing at the top. */
export function nextFacility(
	businessId: string,
	level: number,
): { level: number; price: number; does: string } | undefined {
	if (!hasFacility(businessId)) return undefined;
	const price = FACILITIES[businessId].prices[level];
	const does = FACILITY_TEXT[businessId].does[level];
	return price === undefined || does === undefined ? undefined : { level: level + 1, price, does };
}

/** What improving these businesses cost, which is lost with them. */
export function facilitiesPaid(businesses: readonly Owned[] | undefined): number {
	return (businesses ?? []).reduce((sum, business) => {
		if (!hasFacility(business.businessId)) return sum;
		const { prices } = FACILITIES[business.businessId];
		return sum + prices.slice(0, levelOf(business)).reduce((paid, price) => paid + price, 0);
	}, 0);
}

/** When a Coffee break lets the next shift start, for one that would be ready at `readyAt`; null when it gives nothing. */
export function coffeeBreakAt(
	account: Pick<EconomyAccount, "businesses" | "earlyShift">,
	readyAt: number,
): number | null {
	const minutes = FACILITIES.coffee_shop.minutes[facilityLevel(account.businesses, "coffee_shop") - 1];
	if (minutes === undefined) return null;
	const from = Math.max(readyAt - minutes * MINUTE_MS, (account.earlyShift?.getTime() ?? 0) + DAY_MS);
	return from < readyAt ? from : null;
}

/** An item's price with the owner's Staff discount. */
export function itemPrice(price: number, supermarketLevel: number): number {
	const off = FACILITIES.supermarket.off[supermarketLevel - 1] ?? 0;
	return Math.ceil(price * (1 - off));
}

/** What feeding a pet costs somebody with this much of a Pet kitchen. */
export function petFoodPrice(price: number, restaurantLevel: number): number {
	return Math.ceil(price * (FACILITIES.restaurant.pays[restaurantLevel - 1] ?? 1));
}

/** Quests somebody can still swap today. */
export function swapsLeft(account: Pick<EconomyAccount, "businesses" | "quests">, day: string): number {
	if (account.quests?.day !== day) return 0;
	const swaps = FACILITIES.tech_company.swaps[facilityLevel(account.businesses, "tech_company") - 1] ?? 0;
	return Math.max(0, swaps - (account.quests.swapped?.length ?? 0));
}
