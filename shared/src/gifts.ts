import { z } from "zod";
import { MEMBER_LIMITS } from "./memberDetail";

/** Something from the economy that staff give a member, or that a giveaway hands to whoever wins it. */

export const GIFT_KINDS = ["title", "colour", "pet", "item", "mesos"] as const;

export type GiftKind = (typeof GIFT_KINDS)[number];

export const GIFT_LIMITS = { maxItems: 10, maxMesos: MEMBER_LIMITS.maxMoneyChange } as const;

/** The one gift that has no list to pick from. */
export const MESOS_GIFT_ID = "mesos";

export const giftBody = z
	.object({
		kind: z.enum(GIFT_KINDS),
		id: z.string().regex(/^[a-z0-9_]{1,40}$/, "is not something that can be given"),
		/** How many of an item, or how much money; 1 for the rest. */
		amount: z.number().int().min(1).max(GIFT_LIMITS.maxMesos).default(1),
	})
	.refine((gift) => gift.kind === "item" || gift.kind === "mesos" || gift.amount === 1, "is one of a kind")
	.refine((gift) => gift.kind !== "item" || gift.amount <= GIFT_LIMITS.maxItems, "is too many at once");

export type Gift = z.output<typeof giftBody>;

/** Why one member cannot be given something by hand. */
export type GiftBlock = "owned" | "hasPet" | "full";

/** One thing that can be given, named as the shop names it. */
export interface GiftChoice {
	kind: Exclude<GiftKind, "mesos">;
	id: string;
	name: string;
	/** How many can be given at once. */
	max: number;
	/** Set only on a member's page. */
	blocked?: GiftBlock;
}

/** What a giveaway hands over, in the words its post uses. */
export interface GiftShown extends Gift {
	name: string;
}
