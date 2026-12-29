import { type Business } from "@database/models/economy.schema";
import { BUSINESSES, findBusiness } from "@lib/economy/shop.util";

/** What each record holds, as the database works it out. The snapshot and whatever empties a record share these. */

const sumOf = (list: string, field: string): object => ({ $sum: { $ifNull: [`$${list}.${field}`, []] } });

export const LIQUID = { $add: [{ $ifNull: ["$wallet", 0] }, { $ifNull: ["$bank", 0] }] };

/** Payments that left a record and are not known to have arrived; every record that holds money can have some. */
const OWED = sumOf("owed", "amount");

export const HELD = {
	account: OWED,
	heist: {
		$add: [
			{ $multiply: [{ $ifNull: ["$stake", 0] }, { $size: { $ifNull: ["$crew", []] } }] },
			{ $ifNull: ["$gear.held", 0] },
			OWED,
		],
	},
	bounty: { $add: [{ $ifNull: ["$pot", 0] }, { $ifNull: ["$raid.pot", 0] }, sumOf("raid.crew", "stake"), OWED] },
	lottery: { $add: [{ $ifNull: ["$prizePool", 0] }, OWED] },
	stash: { $add: [{ $ifNull: ["$held", 0] }, OWED] },
} as const;

/** A business bought before its price was stored counts at what the shop asks now; one no longer sold, at nothing. */
export const businessWorth = (business: Pick<Business, "businessId" | "value">): number =>
	business.value ?? findBusiness(business.businessId)?.price ?? 0;

const shopPrice = {
	$switch: {
		branches: BUSINESSES.map(({ id, price }) => ({ case: { $eq: ["$$owned.businessId", id] }, then: price })),
		default: 0,
	},
};

export const PROPERTY = {
	$add: [
		{ $ifNull: ["$house.value", 0] },
		{
			$sum: {
				$map: {
					input: { $ifNull: ["$businesses", []] },
					as: "owned",
					in: { $ifNull: ["$$owned.value", shopPrice] },
				},
			},
		},
	],
};
