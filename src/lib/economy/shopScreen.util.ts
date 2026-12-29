import { ButtonStyle } from "discord.js";
import { ECONOMY } from "@config/constants";
import type { IconName } from "@config/icons";
import { customId } from "@core/button";
import { icon, inlineIcon } from "@core/emoji";
import { type EconomyAccount } from "@database/models/economy.schema";
import { button, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, sectionWithButton, text } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { type Cosmetic, COSMETICS, ownsCosmetic } from "@lib/economy/cosmetics.util";
import { BALANCE_PANEL_ID, SHOP_SECTIONS, PET_RARITIES, SHOP_ID } from "@lib/economy/economy.constants";
import {
	type ShopSection,
	type PetRarityKey,
	type ShopState,
	type Balances,
	type PetRarity,
	type PetSpecies,
	type RoleForSale,
} from "@lib/economy/economy.types";
import { type GuideTopic, smallLink } from "@lib/economy/guide.util";
import { PERK_TEXT, perksOf } from "@lib/economy/petEffects.util";
import { ALL_PETS, PETS_BY_RARITY } from "@lib/economy/pets.util";
import { DAYS_OF_FULL_SELL_BACK, type SellBack, sellBack } from "@lib/economy/rewards.util";
import { BUSINESSES, findBusiness, findShopItem, HOUSES, JOBS, SHOP_ITEMS } from "@lib/economy/shop.util";
import { startHint } from "@lib/economy/starting.util";
import { capitalise, escapeMarkdown, formatMesos, formatNumber, mesosText } from "@lib/format/format.util";

/** The shop, as a drill-down rather than a list of IDs to copy. */

/** How many entries get their own row with a buy button before it pages. */
export const SHOP_PAGE_SIZE = 5;

const SECTION_LABELS: Record<ShopSection, string> = {
	items: "Items",
	houses: "Houses",
	businesses: "Businesses",
	jobs: "Jobs",
	pets: "Pets",
	titles: "Titles",
	styles: "Styles",
	roles: "Roles",
};

/** `-` stands in for an absent part, because a custom ID cannot hold an empty one. */
const NONE = "-";
const FROM_BALANCE = "bal";

/** The part of the state every screen passes on, so the way back to the balance panel survives each press. */
function origin(state: ShopState): Pick<ShopState, "from"> {
	return state.from === "balance" ? { from: "balance" } : {};
}

export function isShopSection(value: string): value is ShopSection {
	return (SHOP_SECTIONS as readonly string[]).includes(value);
}

export function isPetRarity(value: string): value is PetRarityKey {
	return (PET_RARITIES as readonly string[]).includes(value);
}

export function encodeShopState(action: string, state: ShopState, ownerId: string): string {
	return customId(
		SHOP_ID,
		action,
		state.section,
		state.rarity ?? NONE,
		state.selectedId ?? NONE,
		state.page ?? 0,
		state.from === "balance" ? FROM_BALANCE : NONE,
		...(state.price === undefined ? [] : [state.price]),
		ownerId,
	);
}

export function decodeShopState(args: string[]): ShopState {
	const [section = "items", rarity = NONE, selectedId = NONE, page = "0", from = NONE] = args;
	const parsed = Number.parseInt(page, 10);
	// The owner is always last, so a price is there only when something stands between it and `from`.
	const price = args.length > 6 ? Number(args[5]) : Number.NaN;

	return {
		section: isShopSection(section) ? section : "items",
		...(rarity !== NONE && isPetRarity(rarity) ? { rarity } : {}),
		...(selectedId !== NONE ? { selectedId } : {}),
		...(Number.isInteger(parsed) && parsed > 0 ? { page: parsed } : {}),
		...(from === FROM_BALANCE ? { from: "balance" as const } : {}),
		...(Number.isSafeInteger(price) ? { price } : {}),
	};
}

const MAX_BUTTONS_PER_ROW = 5;

/** Split section tabs into balanced rows and disable the active section. */
function sectionTabs(state: ShopState, ownerId: string): ReturnType<typeof row>[] {
	const tabs = SHOP_SECTIONS.map((section) =>
		button({
			id: encodeShopState("nav", { section, ...origin(state) }, ownerId),
			label: SECTION_LABELS[section],
			disabled: section === state.section,
		}),
	);

	const rows = Math.ceil(tabs.length / MAX_BUTTONS_PER_ROW);
	const perRow = Math.ceil(tabs.length / rows);

	return Array.from({ length: rows }, (_, index) => row(...tabs.slice(index * perRow, (index + 1) * perRow)));
}

// Discord buttons come in four colours, so the two rarest share red and Legendary's filter adds a star.
const RARITY_LOOK: Readonly<Record<PetRarity, { style: ButtonStyle; sparkle?: true }>> = {
	Common: { style: ButtonStyle.Secondary },
	Uncommon: { style: ButtonStyle.Success },
	Rare: { style: ButtonStyle.Primary },
	Epic: { style: ButtonStyle.Danger },
	Legendary: { style: ButtonStyle.Danger, sparkle: true },
};

const RARITY_NAMES: Readonly<Record<PetRarityKey, PetRarity>> = {
	common: "Common",
	uncommon: "Uncommon",
	rare: "Rare",
	epic: "Epic",
	legendary: "Legendary",
};

/** The colour, and any icon, of the tab that filters the pets by this rarity; Buy is always green, since buying is not a danger. */
export function rarityLook(rarity: PetRarity): { style: ButtonStyle; icon?: IconName } {
	const look = RARITY_LOOK[rarity];
	return look.sparkle === true ? { style: look.style, icon: "star" } : { style: look.style };
}

export interface Entry {
	id: string;
	name: string;
	emoji: string;
	price: number;
	description: string;
	detail?: string;
	/** Why this entry cannot be bought right now. */
	blocked?: string;
	/** Already yours, and sellable — the button becomes Sell rather than Buy. */
	owned?: boolean;
	refund?: number;
	/** Sells back for its whole price, in the month after the rebalance. */
	fullRefund?: boolean;
	rarity?: PetRarity;
	/** Shown in place of the price, for something that is not for sale. */
	priceText?: string;
	/** A title or style already theirs, to put on or take off. */
	wear?: "wear" | "off";
}

/** What a pet does at full care, in one line beside its price. */
function petDetail(pet: PetSpecies): string {
	const perks = perksOf(pet.rarity).map((perk) => PERK_TEXT[perk].name);
	return [
		`**+${String(pet.boost)}%** pay`,
		...(perks.length > 0 ? [perks.join(", ")] : []),
		...(pet.allowance > 0 ? [`${formatMesos(pet.allowance)}/hour`] : []),
		`feeding ${formatMesos(pet.feedCost)}`,
	].join(" · ");
}

function petEntry(pet: PetSpecies, balances: Balances): Entry {
	return {
		id: pet.id,
		name: pet.name,
		emoji: pet.emoji,
		price: pet.price,
		description: pet.description,
		detail: `**${pet.rarity}** · ${petDetail(pet)}`,
		rarity: pet.rarity,
		...(balances.hasPet ? { blocked: "You already have a pet. Rehome it first." } : {}),
	};
}

/** A property already theirs: offered for sale at what it sells back for, which is 60% unless the full month applies. */
function ownedEntry(balances: Balances, id: string, fallback: number): Pick<Entry, "owned" | "refund" | "fullRefund"> {
	const back = balances.sellBack?.[id];
	return { owned: true, refund: back?.refund ?? fallback, ...(back?.full === true ? { fullRefund: true } : {}) };
}

/** Job requirements as the shop names them, since `laptop` is an id and "Laptop" is what is on sale. */
export function itemNames(ids: readonly string[]): string {
	return ids.map((id) => findShopItem(id)?.name ?? id).join(", ");
}

/** What somebody still needs before they can take a job; null when nothing is missing. */
export function jobNeeds(
	job: Pick<(typeof JOBS)[number], "requirements" | "shifts">,
	ownedItemIds: readonly string[],
	shifts: number,
): string | null {
	const missing = job.requirements.filter((id) => !ownedItemIds.includes(id));
	const needs = [
		...(missing.length > 0 ? [`a ${itemNames(missing)}`] : []),
		...(shifts < (job.shifts ?? 0)
			? [`${String(job.shifts)} shifts worked in any job, and you have ${formatNumber(shifts)}`]
			: []),
	];
	return needs.length > 0 ? `You need ${needs.join(", and ")}.` : null;
}

function cosmeticEntries(slot: "title" | "style", balances: Balances): Entry[] {
	const { owned = [], worn = [] } = balances.cosmetics ?? {};
	const inSlot = COSMETICS.filter((cosmetic) => cosmetic.slot === slot);
	const isTheirs = (cosmetic: Cosmetic): boolean => owned.includes(cosmetic.id);
	// Theirs first, so an earned title is not two pages behind the ones for sale.
	const sorted = [...inSlot.filter(isTheirs), ...inSlot.filter((cosmetic) => !isTheirs(cosmetic))];
	return sorted.map((cosmetic) => {
		const isMine = isTheirs(cosmetic);
		const isWorn = worn.includes(cosmetic.id);
		return {
			id: cosmetic.id,
			name: cosmetic.name,
			emoji: inlineIcon(cosmetic.icon),
			price: cosmetic.price ?? 0,
			description: cosmetic.description,
			...(isMine ? { priceText: "Yours" } : cosmetic.price === undefined ? { priceText: "Earned" } : {}),
			...(isMine
				? { wear: isWorn ? ("off" as const) : ("wear" as const), ...(isWorn ? { detail: "You are wearing it." } : {}) }
				: cosmetic.how !== undefined
					? { blocked: `Not for sale: ${cosmetic.how}.` }
					: {}),
		};
	});
}

/** Everything on sale in one section, already annotated with what you cannot buy. */
export function entriesFor(state: ShopState, balances: Balances): Entry[] {
	switch (state.section) {
		case "houses":
			return HOUSES.map((house) => {
				const isMine = balances.ownsHouse && balances.houseId === house.id;

				return {
					id: house.id,
					name: house.name,
					emoji: house.emoji,
					price: house.price,
					description: house.description,
					detail: `Passive income ${formatMesos(house.income)}/hour`,
					...(isMine ? ownedEntry(balances, house.id, house.price) : {}),
					...(balances.ownsHouse && !isMine ? { blocked: "You already own a house. Sell it first." } : {}),
				};
			});

		case "businesses":
			return BUSINESSES.map((business) => ({
				id: business.id,
				name: business.name,
				emoji: business.emoji,
				price: business.price,
				description: business.description,
				detail: `Passive income ${formatMesos(business.income)}/hour`,
				...(balances.ownedBusinessIds.includes(business.id)
					? ownedEntry(balances, business.id, Math.floor(business.price * ECONOMY.sellBackShare))
					: {}),
			}));

		case "jobs": {
			return JOBS.filter((job) => job.retired !== true).map((job) => {
				const missing = jobNeeds(job, balances.ownedItemIds, balances.shifts ?? 0);

				return {
					id: job.id,
					name: job.name,
					emoji: job.emoji,
					price: 0,
					description: job.description,
					detail: `Pays ${formatMesos(job.basePay)} per shift`,
					...(balances.job === job.name
						? { blocked: "This is already your job." }
						: missing !== null
							? { blocked: missing }
							: {}),
				};
			});
		}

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
					? { blocked: "You already have this role." }
					: role.problem !== null
						? { blocked: escapeMarkdown(role.problem) }
						: {}),
			}));

		case "items":
			return SHOP_ITEMS.map((item) => ({
				id: item.id,
				name: item.name,
				emoji: item.emoji,
				price: item.price,
				description: item.description,
				...(item.usable ? { detail: "Usable from `/inventory`" } : {}),
				...(item.maxHeld !== undefined && (balances.held?.[item.id] ?? 0) >= item.maxHeld
					? { blocked: `You already hold ${String(item.maxHeld)}, the most you can.` }
					: {}),
			}));
	}
}

export function findEntry(state: ShopState, balances: Balances, id: string): Entry | undefined {
	return entriesFor(state, balances).find((entry) => entry.id === id);
}

function priceLabel(entry: Entry): string {
	if (entry.priceText !== undefined) return entry.priceText;
	return entry.price > 0 ? formatMesos(entry.price) : "Free";
}

const SECTION_TOPIC: Readonly<Record<ShopState["section"], GuideTopic>> = {
	items: "shop",
	houses: "property",
	businesses: "property",
	jobs: "jobs",
	pets: "pets",
	titles: "shop",
	styles: "shop",
	roles: "shop",
};

function catalogue(state: ShopState, balances: Balances, ownerId: string, note?: string): ContainerMessage {
	const entries = entriesFor(state, balances);
	const pages = Math.max(1, Math.ceil(entries.length / SHOP_PAGE_SIZE));
	const page = Math.min(Math.max(0, state.page ?? 0), pages - 1);
	const shown = entries.slice(page * SHOP_PAGE_SIZE, page * SHOP_PAGE_SIZE + SHOP_PAGE_SIZE);

	const parts: ContainerPart[] = [
		text(
			`## ${icon("cart")} Shop — ${SECTION_LABELS[state.section]}\n` +
				`Wallet ${formatMesos(balances.wallet, { bold: true, icon: true })} · ${String(entries.filter((entry) => entry.priceText === undefined).length)} for sale` +
				(pages > 1 ? ` · Page ${page + 1} of ${pages}` : "") +
				(balances.opened === false ? `\n-# ${startHint()}` : "") +
				smallLink(SECTION_TOPIC[state.section]),
		),
		divider(),
	];

	if (note !== undefined) parts.push(text(`${icon("check")} ${note}`));

	for (const entry of shown) {
		const owned = entry.owned === true;
		const hint = owned ? `You own this · sells for ${formatMesos(entry.refund ?? 0)}` : (entry.blocked ?? entry.detail);

		parts.push(
			sectionWithButton(
				`**${entry.emoji} ${entry.name}** — ${priceLabel(entry)}\n` +
					`${entry.description}${hint !== undefined ? `\n-# ${hint}` : ""}`,
				entry.wear !== undefined
					? button({
							id: encodeShopState(entry.wear, { ...state, selectedId: entry.id, page }, ownerId),
							label: entry.wear === "wear" ? "Wear" : "Take off",
							style: entry.wear === "wear" ? ButtonStyle.Primary : ButtonStyle.Secondary,
						})
					: owned
						? button({
								id: encodeShopState("sell", { ...state, selectedId: entry.id, page }, ownerId),
								label: "Sell",
								style: ButtonStyle.Danger,
							})
						: button({
								id: encodeShopState("buy", { ...state, selectedId: entry.id, page, price: entry.price }, ownerId),
								label:
									entry.priceText !== undefined
										? "Locked"
										: entry.blocked !== undefined
											? "Unavailable"
											: entry.price > 0
												? "Buy"
												: "Take",
								style: ButtonStyle.Success,
								disabled: entry.blocked !== undefined || balances.wallet < entry.price,
							}),
			),
		);
	}

	if (shown.length === 0) parts.push(text("_Nothing for sale here yet._"));

	parts.push(divider());

	const back =
		state.from === "balance"
			? [
					button({
						id: customId(BALANCE_PANEL_ID, "refresh", ownerId),
						label: "Back to balance",
						icon: "previous",
						style: ButtonStyle.Secondary,
					}),
				]
			: [];

	if (pages > 1) {
		parts.push(
			// `page` rather than `nav`, so Previous on page 1 cannot share a custom ID with the section's own tab.
			row(
				button({
					id: encodeShopState("page", { ...state, page: page - 1 }, ownerId),
					label: "Previous",
					disabled: page <= 0,
				}),
				button({
					id: encodeShopState("page", { ...state, page: page + 1 }, ownerId),
					label: "Next",
					disabled: page >= pages - 1,
				}),
				...back,
			),
		);
	}

	parts.push(...sectionTabs(state, ownerId));

	if (state.section === "titles" || state.section === "styles") {
		parts.push(text("-# They show on `/profile view` and `/economy stats`, and change nothing you earn."));
	}

	if (state.section === "pets") {
		parts.push(
			row(
				...PET_RARITIES.map((rarity) =>
					button({
						id: encodeShopState("nav", { section: "pets", rarity, ...origin(state) }, ownerId),
						label: capitalise(rarity),
						...rarityLook(RARITY_NAMES[rarity]),
						disabled: rarity === state.rarity,
					}),
				),
			),
		);
	}

	if (pages <= 1 && back.length > 0) parts.push(row(...back));

	return containerMessage(container({ category: "economy", parts }));
}

function detail(state: ShopState, balances: Balances, entry: Entry, ownerId: string): ContainerMessage {
	const affordable = balances.wallet >= entry.price;
	const moved = state.price !== undefined && state.price !== entry.price;
	const reason = entry.blocked ?? (affordable ? undefined : "You cannot afford this yet.");

	return containerMessage(
		container({
			category: "economy",
			parts: [
				text(
					`## ${entry.emoji} ${entry.name}\n${entry.description}\n\n` +
						`**Price** ${priceLabel(entry)}  ·  **Wallet** ${formatMesos(balances.wallet, { icon: true })}` +
						(entry.detail !== undefined ? `\n${entry.detail}` : "") +
						(moved ? `\n\nThe price was ${formatMesos(state.price ?? 0)} when you opened the shop.` : "") +
						(reason !== undefined ? `\n\n${icon("warning")} ${reason}` : ""),
				),
				divider(),
				row(
					button({
						id: encodeShopState("buy", { ...state, selectedId: entry.id, price: entry.price }, ownerId),
						label: entry.price > 0 ? `Buy — ${mesosText(entry.price)}` : "Take this job",
						style: ButtonStyle.Success,
						disabled: reason !== undefined,
					}),
					button({
						id: encodeShopState(
							"nav",
							{ section: state.section, ...(state.rarity ? { rarity: state.rarity } : {}), ...origin(state) },
							ownerId,
						),
						label: "Back",
						style: ButtonStyle.Secondary,
					}),
				),
			],
		}),
	);
}

/** Selling asks first, because it pays back less than it cost and cannot be undone. */
export function sellConfirmScreen(
	entry: Entry,
	balances: Balances,
	ownerId: string,
	state: ShopState = { section: "houses" },
): ContainerMessage {
	const houses: ShopState = {
		section: state.section === "businesses" ? "businesses" : "houses",
		selectedId: entry.id,
		...origin(state),
	};
	const refund = entry.refund ?? 0;
	const share =
		entry.fullRefund === true
			? `the whole price, for ${String(DAYS_OF_FULL_SELL_BACK)} days after the economy update`
			: `${String(Math.round(ECONOMY.sellBackShare * 100))}%`;

	return containerMessage(
		container({
			category: "economy",
			parts: [
				text(
					`## ${entry.emoji} Sell ${entry.name}?\n` +
						`It costs ${formatMesos(entry.price)} and you get ${formatMesos(refund, { bold: true, icon: true })} back: ${share}.\n` +
						`-# Wallet after selling: ${formatMesos(balances.wallet + refund)}`,
				),
				divider(),
				row(
					button({
						id: encodeShopState("sell-yes", { ...houses, price: refund }, ownerId),
						label: `Sell for ${mesosText(refund)}`,
						style: ButtonStyle.Danger,
					}),
					button({
						id: encodeShopState("sell-no", houses, ownerId),
						label: "Keep it",
						style: ButtonStyle.Secondary,
					}),
				),
			],
		}),
	);
}

export function shopScreen(state: ShopState, balances: Balances, ownerId: string, note?: string): ContainerMessage {
	if (state.selectedId !== undefined && note === undefined) {
		const entry = findEntry(state, balances, state.selectedId);
		if (entry) return detail(state, balances, entry, ownerId);
	}

	return catalogue(state, balances, ownerId, note);
}

/** What the shop needs to know about a person to price and enable its buttons; roles come from the server. */
export function balancesOf(
	account: EconomyAccount & { opened?: boolean },
	rolesForSale: RoleForSale[] = [],
	now: number = Date.now(),
): Balances {
	const sellBacks: Record<string, SellBack> = {};
	if (account.house !== null) {
		sellBacks[account.house.houseId] = sellBack(
			account.house.value,
			account.house.purchasedAt,
			account.convertedAt,
			now,
		);
	}
	for (const owned of account.businesses) {
		const price = findBusiness(owned.businessId)?.price ?? 0;
		sellBacks[owned.businessId] = sellBack(price, owned.purchasedAt, account.convertedAt, now);
	}
	return {
		wallet: account.wallet,
		...(account.opened === false ? { opened: false } : {}),
		ownsHouse: account.house !== null,
		...(account.house !== null ? { houseId: account.house.houseId } : {}),
		ownedBusinessIds: account.businesses.map((business) => business.businessId),
		ownedItemIds: account.inventory.filter((entry) => entry.quantity > 0).map((entry) => entry.itemId),
		job: account.job,
		shifts: account.worked,
		hasPet: account.pet !== null,
		rolesForSale,
		sellBack: sellBacks,
		cosmetics: {
			owned: COSMETICS.filter((cosmetic) => ownsCosmetic(account, cosmetic)).map((cosmetic) => cosmetic.id),
			worn: [account.title, account.style].filter((id) => typeof id === "string"),
		},
		held: Object.fromEntries(account.inventory.map((entry) => [entry.itemId, entry.quantity])),
	};
}
