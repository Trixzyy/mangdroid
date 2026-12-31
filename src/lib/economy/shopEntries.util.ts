import { ECONOMY } from "@config/constants";
import { icon, inlineIcon } from "@core/emoji";
import { type FactBlock } from "@lib/discord/card.util";
import { nextCareerTitle } from "@lib/economy/careers.util";
import { type Cosmetic, COSMETICS } from "@lib/economy/cosmetics.util";
import { SHOP_BULK } from "@lib/economy/economy.constants";
import { type Balances, type PetSpecies, type ShopState } from "@lib/economy/economy.types";
import { FACILITY_TEXT, hasFacility, itemPrice, nextFacility, petFoodPrice } from "@lib/economy/facilities.util";
import { propertyIncome } from "@lib/economy/passiveIncome.util";
import { PERK_TEXT, perksOf } from "@lib/economy/petEffects.util";
import { ALL_PETS, PETS_BY_RARITY } from "@lib/economy/pets.util";
import { BUSINESSES, findShopItem, HOUSES, JOBS, SHOP_ITEMS } from "@lib/economy/shop.util";
import { discordTime, escapeMarkdown, formatMesos, formatNumber, mesosText } from "@lib/format/format.util";
import { atRate } from "@testify/shared";

/** What each part of the shop sells, as one member sees it. */

const DAY_HOURS = 24;

/** One thing a page says: a heading, its lines under it, and small print. */
export interface Entry {
	id: string;
	name: string;
	emoji: string;
	price: number;
	/** Shown in place of the price, for something that is not simply for sale. */
	priceText?: string;
	description: string;
	/** Small print under the description on its own page. */
	tag?: string;
	/** What it does, shown in the list in place of the description. */
	line?: string;
	/** The small print under it in the list, where the part's own heading already says why something is blocked. */
	small?: string;
	/** What its own page says about it, a spaced block each. */
	facts?: FactBlock[];
	/** Why this entry cannot be bought right now. */
	blocked?: string;
	/** Already yours, and sellable: its page sells rather than buys. */
	owned?: boolean;
	refund?: number;
	/** Sells back for its whole price, in the month after the rebalance. */
	fullRefund?: boolean;
	/** The job they have now. */
	current?: boolean;
	/** A title or colour already theirs, to put on or take off. */
	wear?: "wear" | "off";
	/** What improving this business once more costs. */
	improve?: number;
	/** How many its page also sells in one press, never more than they may hold. */
	bulk?: readonly number[];
}

function petEntry(pet: PetSpecies, balances: Balances): Entry {
	const perks = perksOf(pet.rarity).map((perk) => PERK_TEXT[perk]);
	const allowance = pet.allowance > 0 ? atRate(pet.allowance, balances.passiveRate ?? 100) : 0;
	return {
		id: pet.id,
		name: pet.name,
		emoji: pet.emoji,
		price: pet.price,
		description: pet.description,
		tag: `${pet.rarity} pet`,
		line: `**+${String(pet.boost)}%** to your pay`,
		small: [
			...perks.map((perk) => perk.name),
			`Feeding costs ${formatMesos(petFoodPrice(pet.feedCost, balances.facilities?.restaurant ?? 0))}`,
		].join(" · "),
		facts: [
			{
				icon: "briefcase",
				title: "Bonus",
				lines: [`**+${String(pet.boost)}%** to your pay`],
				small: "From work, catches and scouting",
			},
			...(allowance > 0
				? [
						{
							icon: "clock" as const,
							title: "Allowance",
							lines: [`Up to ${formatMesos(allowance, { bold: true })} an hour`],
						},
					]
				: []),
			...(perks.length > 0
				? [{ icon: "star" as const, title: "Skills", lines: perks.map((perk) => `**${perk.name}** · ${perk.does}`) }]
				: []),
			{ icon: "cart", title: "Feeding", lines: [`${formatMesos(pet.feedCost, { bold: true })} each time`] },
		],
		...(balances.hasPet ? { blocked: "You already have a pet. Rehome it first." } : {}),
	};
}

/** What a business has been improved to, what comes next, and that it goes with the business. */
function facilityFacts(businessId: string, level: number): FactBlock[] {
	if (!hasFacility(businessId)) return [];
	const { name, does, honest } = FACILITY_TEXT[businessId];
	const now = does[level - 1];
	const next = nextFacility(businessId, level);
	return [
		...(now === undefined ? [] : [{ icon: "check" as const, title: `${name}, level ${String(level)}`, lines: [now] }]),
		...(next === undefined
			? []
			: [
					{
						icon: "star" as const,
						title: now === undefined ? `Improve it: ${name}` : `${name}, level ${String(next.level)}`,
						lines: [next.does, `Costs ${formatMesos(next.price, { bold: true })}`],
						small: `${honest}. Selling the business or a prestige loses it, and nothing comes back`,
					},
				]),
	];
}

function facilityOffer(businessId: string): FactBlock[] {
	const next = nextFacility(businessId, 0);
	if (next === undefined || !hasFacility(businessId)) return [];
	return [
		{
			icon: "star",
			title: `Can be improved: ${FACILITY_TEXT[businessId].name}`,
			lines: [next.does],
			small: `For ${mesosText(next.price)}, once it is yours`,
		},
	];
}

/** What a house or business pays, how soon that covers its price, and what selling it returns. */
function propertyEntry(
	property: (typeof HOUSES)[number] | (typeof BUSINESSES)[number],
	balances: Balances,
	owned: boolean,
	blocked?: string,
): Entry {
	const income = propertyIncome(property.income, balances.passiveRate ?? 100, balances.prestige);
	const back = balances.sellBack?.[property.id];
	const usualRefund = Math.floor(property.price * ECONOMY.sellBackShare);
	const refund = back?.refund ?? usualRefund;
	const selling = (back: number): FactBlock => ({
		icon: "moneybag",
		title: "Selling",
		lines: [`You get ${formatMesos(back, { bold: true })} back`],
	});
	const days = `${formatNumber(Math.ceil(property.price / (income * DAY_HOURS)))} days`;

	const pays: FactBlock = {
		icon: "clock",
		title: "Income",
		lines: [
			`${formatMesos(income, { bold: true })} an hour`,
			...(owned ? [] : [`Pays for itself in about **${days}**`]),
		],
		small: "While you are around at least once a day",
	};

	const level = owned ? (balances.facilities?.[property.id] ?? 0) : 0;
	const next = nextFacility(property.id, level);

	return {
		id: property.id,
		name: property.name,
		emoji: property.emoji,
		price: property.price,
		description: property.description,
		line: `${formatMesos(income)} an hour`,
		...(owned
			? {
					priceText: "Yours",
					small: [
						`Sells back for ${formatMesos(refund)}`,
						...(next === undefined ? [] : [level === 0 ? "Can be improved" : "Can be improved again"]),
					].join(" · "),
					facts: [pays, selling(refund), ...facilityFacts(property.id, level)],
					...(next === undefined ? {} : { improve: next.price }),
					owned: true,
					refund,
					...(back?.full === true ? { fullRefund: true } : {}),
				}
			: {
					small: `Pays for itself in about ${days}`,
					facts: [pays, selling(usualRefund), ...facilityOffer(property.id)],
					...(blocked !== undefined ? { blocked } : {}),
				}),
	};
}

/** Job requirements as the shop names them, since `laptop` is an id and "Laptop" is what is on sale. */
export function itemNames(ids: readonly string[]): string {
	return ids.map((id) => findShopItem(id)?.name ?? id).join(", ");
}

/** What somebody still needs before they can take a job; null when nothing is missing. */
export function jobNeeds(
	job: Pick<(typeof JOBS)[number], "requirements" | "anyOf" | "shifts">,
	ownedItemIds: readonly string[],
	shifts: number,
): string | null {
	const missing = job.requirements.filter((id) => !ownedItemIds.includes(id));
	const needs = [
		...(missing.length > 0 ? [`a ${itemNames(missing)}`] : []),
		...(job.anyOf?.itemIds.some((id) => ownedItemIds.includes(id)) === false ? [job.anyOf.words] : []),
		...(shifts < (job.shifts ?? 0)
			? [`${String(job.shifts)} shifts worked in any job, and you have ${formatNumber(shifts)}`]
			: []),
	];
	return needs.length > 0 ? `You need ${needs.join(", and ")}.` : null;
}

/** Why another job has to wait. */
export function changeWait(freeAt: number): string {
	return `You took a job today. You can take another ${discordTime(freeAt, "R")}.`;
}

function jobEntry(job: (typeof JOBS)[number], balances: Balances): Entry {
	const current = balances.job === job.name;
	const missing = current ? null : jobNeeds(job, balances.ownedItemIds, balances.shifts ?? 0);
	const wait = balances.jobFreeAt !== undefined && !current ? changeWait(balances.jobFreeAt) : null;
	const experience = balances.careers?.[job.id] ?? 0;
	const next = nextCareerTitle(job.id, experience);
	const pay = `${formatMesos(job.basePay)} a shift`;
	return {
		id: job.id,
		name: job.name,
		emoji: job.emoji,
		price: 0,
		priceText: pay,
		description: job.description,
		...(missing !== null ? { small: missing } : {}),
		facts: [
			{
				icon: "mesos",
				title: "Pay",
				lines: [`${formatMesos(job.basePay, { bold: true })} a shift`],
				small: "Rises with your job level",
			},
			...(job.task === undefined ? [] : [{ icon: "clipboard" as const, title: "On a shift", lines: [job.task] }]),
			...(experience > 0 || next !== undefined
				? [
						{
							icon: "star" as const,
							title: "Experience",
							lines: [`**${formatNumber(experience)}** ${experience === 1 ? "shift" : "shifts"} in this job`],
							...(next === undefined ? {} : { small: `The title ${next.name} at ${String(next.at)}` }),
						},
					]
				: []),
			{
				icon: "check",
				title: "Cost",
				lines: ["Free to take"],
				small: "Your job level comes with you. You can change jobs once a day",
			},
		],
		...(current ? { current: true, blocked: "This is already your job." } : {}),
		...((missing ?? wait) !== null ? { blocked: missing ?? wait ?? "" } : {}),
	};
}

function cosmeticEntries(slot: Cosmetic["slot"], balances: Balances): Entry[] {
	const { owned = [], worn = [] } = balances.cosmetics ?? {};
	const inSlot = COSMETICS.filter(
		(cosmetic) => cosmetic.slot === slot && (cosmetic.hidden !== true || owned.includes(cosmetic.id)),
	);
	const isTheirs = (cosmetic: Cosmetic): boolean => owned.includes(cosmetic.id);
	// Theirs first, so an earned title is not two pages behind the ones for sale.
	const sorted = [...inSlot.filter(isTheirs), ...inSlot.filter((cosmetic) => !isTheirs(cosmetic))];
	return sorted.map((cosmetic) => {
		const isMine = isTheirs(cosmetic);
		const isWorn = worn.includes(cosmetic.id);
		return {
			id: cosmetic.id,
			name: cosmetic.name,
			emoji: icon(cosmetic.icon),
			price: cosmetic.price ?? 0,
			description: cosmetic.description,
			facts: [
				{
					icon: "image",
					title: "Where it shows",
					lines: ["Your profile, stats, rank card and the leaderboard"],
					small: "It changes nothing you earn",
				},
				{ icon: "check", title: "Yours to keep", lines: ["Put it on or take it off when you like"] },
			],
			...(isMine
				? { priceText: isWorn ? "Wearing it" : "Yours", wear: isWorn ? ("off" as const) : ("wear" as const) }
				: cosmetic.how !== undefined
					? { priceText: "Not earned yet", blocked: `Not for sale: ${cosmetic.how}.` }
					: {}),
		};
	});
}

function itemEntry(item: (typeof SHOP_ITEMS)[number], balances: Balances): Entry {
	const held = balances.held?.[item.id] ?? 0;
	const full = item.maxHeld !== undefined && held >= item.maxHeld;
	const price = itemPrice(item.price, balances.facilities?.supermarket ?? 0);
	const bulk =
		item.oneIsEnough === true ? [] : SHOP_BULK.filter((amount) => held + amount <= (item.maxHeld ?? Infinity));
	return {
		id: item.id,
		name: item.name,
		emoji: item.emoji,
		price,
		description: item.description,
		...(bulk.length > 0 ? { bulk } : {}),
		...(held > 0 && !full ? { small: `You hold ${formatNumber(held)}` } : {}),
		facts: [
			...(price < item.price
				? [
						{
							icon: "tag" as const,
							title: "Your Supermarket",
							lines: [`Saves you ${formatMesos(item.price - price, { bold: true })}`],
							small: `Everybody else pays ${formatMesos(item.price)}`,
						},
					]
				: []),
			...(held > 0 ? [{ icon: "box" as const, title: "You hold", lines: [`**${formatNumber(held)}** already`] }] : []),
			...(item.usable ? [{ icon: "check" as const, title: "Using it", lines: ["Press **Use** in `/inventory`"] }] : []),
		],
		...(full ? { blocked: `You already hold ${String(item.maxHeld)}, the most you can.` } : {}),
	};
}

/** Everything in one section, already annotated with what they cannot buy. */
export function entriesFor(state: ShopState, balances: Balances): Entry[] {
	switch (state.section) {
		case "home":
			return [];

		case "houses":
			return HOUSES.map((house) => {
				const isMine = balances.ownsHouse && balances.houseId === house.id;
				const blocked =
					balances.ownsHouse && !isMine ? "You live in one house at a time, so sell yours first." : undefined;
				return propertyEntry(house, balances, isMine, blocked);
			});

		case "businesses":
			return BUSINESSES.map((business) =>
				propertyEntry(business, balances, balances.ownedBusinessIds.includes(business.id)),
			);

		case "jobs":
			return JOBS.filter((job) => job.retired !== true).map((job) => jobEntry(job, balances));

		case "pets":
			return (state.rarity === undefined ? ALL_PETS : PETS_BY_RARITY[state.rarity]).map((pet) =>
				petEntry(pet, balances),
			);

		case "titles":
			return cosmeticEntries("title", balances);

		case "styles":
			return cosmeticEntries("style", balances);

		case "roles":
			return balances.rolesForSale.map((role) => ({
				id: role.roleId,
				name: escapeMarkdown(role.name),
				emoji: inlineIcon("tag"),
				price: role.price,
				description: "A role in this server, yours to keep.",
				...(role.held
					? { priceText: "Yours", blocked: "You already have this role." }
					: role.problem !== null
						? { blocked: escapeMarkdown(role.problem) }
						: {}),
			}));

		case "items":
			return SHOP_ITEMS.map((item) => itemEntry(item, balances));
	}
}

export function findEntry(state: ShopState, balances: Balances, id: string): Entry | undefined {
	return entriesFor(state, balances).find((entry) => entry.id === id);
}
