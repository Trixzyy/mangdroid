/**
 * Every way money can enter, leave or cross somebody's account. Each balance change names one, and the server's daily
 * record adds up by it, so a line removed or renamed here orphans what is already stored under it.
 */

/**
 * `created` is new money and `destroyed` is gone for good. `moved` changes hands between two members. `held` goes into or
 * comes back out of something the bot keeps for them, such as a heist's stakes. `property` is swapped with something
 * worth money. `reversed` undoes a charge. `staff` was done by hand, and `ended` left with an account or a prestige.
 */
export type MoneyClass = "created" | "destroyed" | "moved" | "held" | "property" | "reversed" | "staff" | "ended";

/** Which way the source moves a balance; `either` is for a change worked out from what the account holds. */
type MoneyFlow = "in" | "out" | "either";

export const MONEY_SOURCES = {
	"starting-money": { kind: "created", flow: "in" },
	"upgrade-refund": { kind: "created", flow: "in" },
	shift: { kind: "created", flow: "in" },
	"shift-extra": { kind: "created", flow: "in" },
	daily: { kind: "created", flow: "in" },
	beg: { kind: "created", flow: "in" },
	"catch-sold": { kind: "created", flow: "in" },
	"scout-trip": { kind: "created", flow: "in" },
	plantation: { kind: "created", flow: "in" },
	"pet-trip": { kind: "created", flow: "in" },
	quest: { kind: "created", flow: "in" },
	"quest-bonus": { kind: "created", flow: "in" },
	"weekly-goal": { kind: "created", flow: "in" },
	"town-contract": { kind: "created", flow: "in" },
	achievement: { kind: "created", flow: "in" },
	"first-step": { kind: "created", flow: "in" },
	"hourly-income": { kind: "created", flow: "in" },
	treasure: { kind: "created", flow: "in" },
	"heist-won": { kind: "created", flow: "in" },

	item: { kind: "destroyed", flow: "out" },
	"pet-bought": { kind: "destroyed", flow: "out" },
	"pet-food": { kind: "destroyed", flow: "out" },
	cosmetic: { kind: "destroyed", flow: "out" },
	"boat-ticket": { kind: "destroyed", flow: "out" },
	/** An improvement to a business is spent, not swapped: selling the business never gives it back. */
	facility: { kind: "destroyed", flow: "out" },
	"shop-role": { kind: "destroyed", flow: "out" },
	"robbery-fine": { kind: "destroyed", flow: "out" },

	"pet-rehomed": { kind: "reversed", flow: "in" },
	"pet-food-back": { kind: "reversed", flow: "in" },
	"shop-role-back": { kind: "reversed", flow: "in" },
	/** What the removed casino still held was never counted as held, so it comes back as a reversal. */
	"casino-refund": { kind: "reversed", flow: "in" },

	"transfer-sent": { kind: "moved", flow: "out" },
	"transfer-received": { kind: "moved", flow: "in" },
	"robbery-lost": { kind: "moved", flow: "out" },
	"robbery-gained": { kind: "moved", flow: "in" },
	"compensation-paid": { kind: "moved", flow: "out" },
	"compensation-received": { kind: "moved", flow: "in" },
	/** Money on its way to an account that was closed or erased before it arrived, back with whoever sent it. */
	"payment-returned": { kind: "moved", flow: "in" },

	"heist-stake": { kind: "held", flow: "out" },
	"heist-stake-back": { kind: "held", flow: "in" },
	"heist-gear": { kind: "held", flow: "out" },
	"heist-gear-back": { kind: "held", flow: "in" },
	"bounty-posted": { kind: "held", flow: "out" },
	"bounty-back": { kind: "held", flow: "in" },
	"raid-stake": { kind: "held", flow: "out" },
	"raid-stake-back": { kind: "held", flow: "in" },
	"raid-loot-lost": { kind: "held", flow: "out" },
	/** Loot taken for a raid that somebody else had already finished. */
	"raid-loot-back": { kind: "held", flow: "in" },
	"raid-won": { kind: "held", flow: "in" },
	"raid-defended": { kind: "held", flow: "in" },
	"lottery-ticket": { kind: "held", flow: "out" },
	"lottery-ticket-back": { kind: "held", flow: "in" },
	"lottery-prize": { kind: "held", flow: "in" },
	"stash-robbed": { kind: "held", flow: "out" },
	"stash-found": { kind: "held", flow: "in" },

	"house-bought": { kind: "property", flow: "out" },
	"house-sold": { kind: "property", flow: "in" },
	"business-bought": { kind: "property", flow: "out" },
	"business-sold": { kind: "property", flow: "in" },

	/** Mesos a giveaway handed to a winner. */
	"giveaway-prize": { kind: "staff", flow: "in" },
	"staff-added": { kind: "staff", flow: "in" },
	"staff-removed": { kind: "staff", flow: "out" },

	/** What an account still held when its owner closed it, staff wiped it or the person's data was deleted. */
	"account-closed": { kind: "ended", flow: "either" },
	prestige: { kind: "ended", flow: "either" },
} as const satisfies Record<string, { kind: MoneyClass; flow: MoneyFlow }>;

export type MoneySource = keyof typeof MONEY_SOURCES;

type SourceFlowing<F extends MoneyFlow> = {
	[S in MoneySource]: (typeof MONEY_SOURCES)[S]["flow"] extends F ? S : never;
}[MoneySource];

export type MoneyIn = SourceFlowing<"in">;
export type MoneyOut = SourceFlowing<"out">;

/**
 * A source that takes money out of a balance for the bot to hold, or for another member, or pays it back in. The same
 * amount is booked with the opposite sign where the money is held, so over time the two add up to nothing.
 */
type PairedSource = {
	[S in MoneySource]: (typeof MONEY_SOURCES)[S]["kind"] extends "held" | "moved" ? S : never;
}[MoneySource];

export const PAIRED_SOURCES = Object.entries(MONEY_SOURCES)
	.filter(([, { kind }]) => kind === "held" || kind === "moved")
	.map(([source]) => source as PairedSource);

/** What changes held money without touching anybody's balance. */
export const HELD_ONLY_SOURCES = {
	"heist-lost": "destroyed",
	"gear-used": "destroyed",
	"bounty-fee": "destroyed",
	/** What is left of a pot once everybody is paid: rounding, and the share of a poster who is gone. */
	"pot-left": "destroyed",
	"lottery-left": "destroyed",
	/** The pool a lottery starts with, put in again after each draw; below zero when a smaller one replaces it. */
	"lottery-base": "created",
	/** The worth of a catch Mango took from a bag. */
	"stash-catch": "created",
	/** Held for somebody who was erased, or in something that was deleted, with nobody left to pay. */
	"held-closed": "ended",
} as const satisfies Record<string, MoneyClass>;

export type HeldSource = PairedSource | keyof typeof HELD_ONLY_SOURCES;

export type PropertySource = Extract<
	MoneySource,
	"house-bought" | "house-sold" | "business-bought" | "business-sold" | "prestige" | "account-closed"
>;

/**
 * What the activity record counts, by the deed that is already counted for quests. A contract is
 * nobody's deed: it is counted once, by the action that filled it.
 */
export const ACTIVITY_OF_DEED = {
	work: "shifts",
	fish: "fishing",
	hunt: "hunting",
	scout: "scouting",
	quest: "quests",
	contract: "contracts",
} as const;

export type Activity = (typeof ACTIVITY_OF_DEED)[keyof typeof ACTIVITY_OF_DEED];

export function activityOf(deed: string): Activity | null {
	return Object.hasOwn(ACTIVITY_OF_DEED, deed) ? ACTIVITY_OF_DEED[deed as keyof typeof ACTIVITY_OF_DEED] : null;
}
