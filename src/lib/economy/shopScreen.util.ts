import { ButtonStyle } from "discord.js";
import { ECONOMY } from "@config/constants";
import type { IconName } from "@config/icons";
import { customId } from "@core/button";
import { icon } from "@core/emoji";
import { type EconomyAccount } from "@database/models/economy.schema";
import { type FactBlock, factPart } from "@lib/discord/card.util";
import { button, option, row, select, selectRow } from "@lib/discord/components.util";
import { container, containerMessage, divider, sectionWithButton, text } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { jobFreeAt } from "@lib/economy/careers.util";
import { COSMETICS, findCosmetic, ownsCosmetic } from "@lib/economy/cosmetics.util";
import {
	BALANCE_PANEL_ID,
	PET_RARITIES,
	SHOP_BULK,
	SHOP_ID,
	SHOP_PARTS,
	SHOP_SECTIONS,
} from "@lib/economy/economy.constants";
import {
	type Balances,
	type PetRarityKey,
	type RoleForSale,
	type ShopPart,
	type ShopSection,
	type ShopState,
} from "@lib/economy/economy.types";
import { facilitiesPaid } from "@lib/economy/facilities.util";
import { type GuideTopic, smallLink } from "@lib/economy/guide.util";
import { propertyIncome } from "@lib/economy/passiveIncome.util";
import { ALL_PETS, findPet, PETS_BY_RARITY } from "@lib/economy/pets.util";
import { DAYS_OF_FULL_SELL_BACK, type SellBack, sellBack } from "@lib/economy/rewards.util";
import { BUSINESSES, findBusiness, findHouse, findItem, JOBS } from "@lib/economy/shop.util";
import { entriesFor, type Entry, findEntry } from "@lib/economy/shopEntries.util";
import { startHint } from "@lib/economy/starting.util";
import { capitalise, escapeMarkdown, formatMesos, formatNumber, mesosText } from "@lib/format/format.util";

/** The shop: a front page, six parts with one menu between them, and a page for each thing where it is bought. */

/** How many entries get their own row before it pages. */
export const SHOP_PAGE_SIZE = 5;

/** The six colours are one short list, so they share a page. */
const COLOURS_PAGE_SIZE = 6;

const PARTS: Readonly<Record<ShopPart, { label: string; icon: IconName; opens: ShopSection; what: string }>> = {
	items: { label: "Items", icon: "box", opens: "items", what: "Rods, a rifle, locks and a laptop" },
	property: {
		label: "Property",
		icon: "home",
		opens: "houses",
		what: "Houses and businesses that pay you every hour",
	},
	jobs: { label: "Jobs", icon: "briefcase", opens: "jobs", what: "What `/work` pays you for" },
	pets: {
		label: "Pets",
		icon: "star",
		opens: "pets",
		what: `${String(ALL_PETS.length)} companions that help you earn`,
	},
	looks: { label: "Looks", icon: "pencil", opens: "titles", what: "Titles and colours for your profile" },
	roles: { label: "Roles", icon: "tag", opens: "roles", what: "Roles for this server, yours to keep" },
};

const PART_OF: Readonly<Record<Exclude<ShopSection, "home">, ShopPart>> = {
	items: "items",
	houses: "property",
	businesses: "property",
	jobs: "jobs",
	pets: "pets",
	titles: "looks",
	styles: "looks",
	roles: "roles",
};

/** The parts that are two lists, with the button that opens each. */
const HALVES: Readonly<Partial<Record<ShopPart, readonly { section: ShopSection; label: string }[]>>> = {
	property: [
		{ section: "houses", label: "Houses" },
		{ section: "businesses", label: "Businesses" },
	],
	looks: [
		{ section: "titles", label: "Titles" },
		{ section: "styles", label: "Colours" },
	],
};

/** `-` stands in for an absent part, because a custom ID cannot hold an empty one. */
const NONE = "-";
const FROM_BALANCE = "bal";
const BUY_SEVERAL = "buy-";
const ANY_RARITY = "all";

/** The part of the state every screen passes on, so the way back to the balance panel survives each press. */
function origin(state: ShopState): Pick<ShopState, "from"> {
	return state.from === "balance" ? { from: "balance" } : {};
}

/** The list somebody was looking at, without what they had open in it. */
export function listState(state: ShopState): ShopState {
	const { selectedId: _selected, price: _price, ...list } = state;
	return list;
}

function isShopSection(value: string): value is ShopSection {
	return (SHOP_SECTIONS as readonly string[]).includes(value);
}

/** The list a word opens: a part's name, one of the names from before there were parts, or nothing it knows. */
export function sectionFor(word: string): ShopSection {
	if ((SHOP_PARTS as readonly string[]).includes(word)) return PARTS[word as ShopPart].opens;
	return isShopSection(word) ? word : "home";
}

/** How many a buy button asks for; null for any other button, or an amount the shop does not sell at once. */
export function amountBought(action: string): number | null {
	if (action === "buy") return 1;
	return SHOP_BULK.find((amount) => action === `${BUY_SEVERAL}${String(amount)}`) ?? null;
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
	const [section = "home", rarity = NONE, selectedId = NONE, page = "0", from = NONE] = args;
	const parsed = Number.parseInt(page, 10);
	// The owner is always last, so a price is there only when something stands between it and `from`.
	const price = args.length > 6 ? Number(args[5]) : Number.NaN;

	return {
		section: sectionFor(section),
		...(rarity !== NONE && isPetRarity(rarity) ? { rarity } : {}),
		...(selectedId !== NONE ? { selectedId } : {}),
		...(Number.isInteger(parsed) && parsed > 0 ? { page: parsed } : {}),
		...(from === FROM_BALANCE ? { from: "balance" as const } : {}),
		...(Number.isSafeInteger(price) ? { price } : {}),
	};
}

function backToBalance(state: ShopState, ownerId: string): ContainerPart[] {
	if (state.from !== "balance") return [];
	return [
		row(button({ id: customId(BALANCE_PANEL_ID, "refresh", ownerId), label: "Back to balance", icon: "previous" })),
	];
}

/** The one way between parts, the same on every screen, showing which part this is. */
function partMenu(state: ShopState, ownerId: string): ContainerPart {
	const here = state.section === "home" ? null : PART_OF[state.section];
	return selectRow(
		select({
			id: encodeShopState("go", { section: state.section, ...origin(state) }, ownerId),
			placeholder: "Choose a part of the shop",
			options: [
				...(here === null ? [] : [option({ value: "home", label: "Shop front", icon: "cart" })]),
				...SHOP_PARTS.map((part) =>
					option({ value: part, label: PARTS[part].label, icon: PARTS[part].icon, selected: part === here }),
				),
			],
		}),
	);
}

/** What a member's houses and businesses pay an hour, and how many they are. */
function propertyOf(balances: Balances): { count: number; perHour: number } {
	const house = balances.ownsHouse ? findHouse(balances.houseId ?? "") : undefined;
	const incomes = [
		...(balances.ownsHouse ? [house?.income ?? 0] : []),
		...BUSINESSES.filter(({ id }) => balances.ownedBusinessIds.includes(id)).map(({ income }) => income),
	];
	const rate = balances.passiveRate ?? 100;
	return {
		count: incomes.length,
		perHour: incomes.reduce((sum, income) => sum + propertyIncome(income, rate, balances.prestige), 0),
	};
}

/** Whether they work somewhere: an account with no job stores a word for it. */
function employed(balances: Balances): boolean {
	return JOBS.some((job) => job.name === balances.job);
}

function shiftsText(shifts: number, bold = false): string {
	const count = bold ? `**${formatNumber(shifts)}**` : formatNumber(shifts);
	return `${count} shift${shifts === 1 ? "" : "s"}`;
}

/** What somebody already has from one part, for its line on the front page. */
function yoursIn(part: ShopPart, balances: Balances): string {
	switch (part) {
		case "items": {
			const names = Object.entries(balances.held ?? {})
				.filter(([, quantity]) => quantity > 0)
				.map(([id]) => findItem(id)?.name ?? id);
			if (names.length === 0) return "You hold nothing yet";
			const more = names.length - 2;
			if (more <= 0) return `You hold: ${names.join(", ")}`;
			return `You hold: ${names.slice(0, 2).join(", ")} and ${formatNumber(more)} more`;
		}

		case "property": {
			const { count, perHour } = propertyOf(balances);
			return count === 0 ? "You own none yet" : `You own ${String(count)} · ${formatMesos(perHour)} an hour`;
		}

		case "jobs":
			return employed(balances)
				? `You are a ${balances.job} · ${shiftsText(balances.shifts ?? 0)}`
				: "You have no job yet. They are free to take";

		case "pets":
			return balances.hasPet
				? `You have: ${findPet(balances.petId ?? "")?.name ?? "a pet"}`
				: "You do not have one yet";

		case "looks": {
			const worn = (balances.cosmetics?.worn ?? []).flatMap((id) => findCosmetic(id)?.name ?? []);
			return worn.length === 0 ? "You are wearing none" : `Wearing ${worn.join(" and ")}`;
		}

		case "roles":
			return balances.rolesForSale.length === 0
				? "None for sale right now"
				: `${String(balances.rolesForSale.length)} for sale`;
	}
}

function walletText(balances: Balances): string {
	return `Wallet ${formatMesos(balances.wallet, { bold: true, icon: true })}`;
}

function hint(balances: Balances): string {
	return balances.opened === false ? `\n-# ${startHint()}` : "";
}

function frontPage(state: ShopState, balances: Balances, ownerId: string, note?: string): ContainerMessage {
	const bank = balances.bank === undefined ? "" : ` · Bank ${formatMesos(balances.bank, { bold: true })}`;
	return containerMessage(
		container({
			category: "economy",
			parts: [
				text(`## ${icon("cart")} Shop\n${walletText(balances)}${bank}${hint(balances)}${smallLink("shop")}`),
				divider(),
				...(note !== undefined ? [text(`${icon("check")} ${note}`)] : []),
				...SHOP_PARTS.map((part) =>
					text(
						`${icon(PARTS[part].icon)} **${PARTS[part].label}**\n${PARTS[part].what}\n-# ${yoursIn(part, balances)}`,
					),
				),
				divider(),
				partMenu(state, ownerId),
				...backToBalance(state, ownerId),
			],
		}),
	);
}

function priceLabel(entry: Entry): string {
	if (entry.priceText !== undefined) return entry.priceText;
	return entry.price > 0 ? formatMesos(entry.price) : "Free";
}

const PART_TOPIC: Readonly<Record<ShopPart, GuideTopic>> = {
	items: "shop",
	property: "property",
	jobs: "jobs",
	pets: "pets",
	looks: "shop",
	roles: "shop",
};

/** The lines under a part's name: the wallet, and the one thing worth knowing there. */
/** Tells somebody with a custom role why their cards show its colours, or how to get them back. */
function cardRoleHint({ cardRole, cosmetics }: Balances): string {
	if (cardRole === undefined) return "";
	const role = `your **${escapeMarkdown(cardRole)}** role`;
	const worn = (cosmetics?.worn ?? []).some((id) => findCosmetic(id, "style") !== undefined);
	return worn
		? `\n-# Take off your colour to show the ones from ${role} on your rank card and the leaderboard.`
		: `\n-# Your rank card and the leaderboard show the colours of ${role}. A colour you wear from here takes their place.`;
}

function headerLines(section: Exclude<ShopSection, "home">, balances: Balances, paged: string): string {
	const wallet = `${walletText(balances)}${paged}`;
	switch (section) {
		case "houses":
		case "businesses": {
			const { perHour } = propertyOf(balances);
			const yours = perHour > 0 ? ` · Yours pay **${formatNumber(perHour)}** an hour` : "";
			const one =
				section === "houses"
					? `\n-# You live in one house at a time${balances.ownsHouse ? ", so sell yours before you move" : ""}.`
					: "";
			return `${wallet}${yours}${one}`;
		}
		case "jobs":
			return employed(balances)
				? `You are a **${balances.job}** · job level **${String(balances.jobLevel ?? 0)}** · ${shiftsText(balances.shifts ?? 0, true)}`
				: "You have no job, so `/work` finds you odd jobs. These are free to take.";
		case "pets":
			return (
				`${wallet}\n-# Each adds to your pay from work, catches and scouting. ` +
				(balances.hasPet
					? "You can look after one at a time, so rehome yours first."
					: "You can look after one at a time.")
			);
		case "titles":
		case "styles":
			return (
				`${wallet}\n-# They show on your profile, stats, rank card and the leaderboard, and change nothing you earn.` +
				(section === "styles" ? cardRoleHint(balances) : "")
			);
		case "items":
		case "roles":
			return wallet;
	}
}

/** Looks change with one press; everything else opens its own page, green when it can be bought now. */
function entryButton(entry: Entry, state: ShopState, balances: Balances, ownerId: string): ReturnType<typeof button> {
	const chosen = { ...state, selectedId: entry.id };
	if (entry.wear !== undefined) {
		return button({
			id: encodeShopState(entry.wear, chosen, ownerId),
			label: entry.wear === "wear" ? "Wear" : "Take off",
			style: entry.wear === "wear" ? ButtonStyle.Primary : ButtonStyle.Secondary,
		});
	}
	const ready = entry.blocked === undefined && entry.owned !== true && balances.wallet >= entry.price;
	return button({
		id: encodeShopState("open", { ...chosen, price: entry.price }, ownerId),
		label: entry.current === true ? "Your job" : entry.owned === true ? "Manage" : "View",
		style: ready ? ButtonStyle.Success : ButtonStyle.Secondary,
		disabled: entry.current === true,
	});
}

function rarityMenu(state: ShopState, ownerId: string): ContainerPart {
	return selectRow(
		select({
			id: encodeShopState("rarity", { section: "pets", ...origin(state) }, ownerId),
			options: [
				option({
					value: ANY_RARITY,
					label: `All ${String(ALL_PETS.length)} pets`,
					selected: state.rarity === undefined,
				}),
				...PET_RARITIES.map((rarity) => {
					const pets = PETS_BY_RARITY[rarity];
					return option({
						value: rarity,
						label: capitalise(rarity),
						description: `${String(pets.length)} pets, from ${mesosText(Math.min(...pets.map((pet) => pet.price)))}`,
						selected: rarity === state.rarity,
					});
				}),
			],
		}),
	);
}

function halvesRow(part: ShopPart, state: ShopState, ownerId: string): ContainerPart[] {
	const halves = HALVES[part];
	if (halves === undefined) return [];
	return [
		row(
			...halves.map(({ section, label }) =>
				button({
					id: encodeShopState("nav", { section, ...origin(state) }, ownerId),
					label,
					style: section === state.section ? ButtonStyle.Primary : ButtonStyle.Secondary,
					disabled: section === state.section,
				}),
			),
		),
	];
}

function catalogue(state: ShopState, balances: Balances, ownerId: string, note?: string): ContainerMessage {
	if (state.section === "home") return frontPage(state, balances, ownerId, note);

	const part = PART_OF[state.section];
	const entries = entriesFor(state, balances);
	const size = state.section === "styles" ? COLOURS_PAGE_SIZE : SHOP_PAGE_SIZE;
	const pages = Math.max(1, Math.ceil(entries.length / size));
	const page = Math.min(Math.max(0, state.page ?? 0), pages - 1);
	const here: ShopState = { ...listState(state), page };
	const shown = entries.slice(page * size, page * size + size);

	const paged = pages > 1 ? ` · Page ${String(page + 1)} of ${String(pages)}` : "";

	const parts: ContainerPart[] = [
		text(
			`## ${icon(PARTS[part].icon)} ${PARTS[part].label}\n${headerLines(state.section, balances, paged)}${hint(balances)}${smallLink(PART_TOPIC[part])}`,
		),
		...halvesRow(part, state, ownerId),
		...(part === "pets" ? [rarityMenu(state, ownerId)] : []),
		divider(),
		...(note !== undefined ? [text(`${icon("check")} ${note}`)] : []),
		...shown.map((entry) => {
			const small = entry.small ?? entry.blocked;
			return sectionWithButton(
				`**${entry.emoji} ${entry.name}** · ${priceLabel(entry)}\n${entry.line ?? entry.description}` +
					(small !== undefined && entry.current !== true ? `\n-# ${small}` : ""),
				entryButton(entry, here, balances, ownerId),
			);
		}),
		...(shown.length === 0 ? [text("_Nothing for sale here yet._")] : []),
		divider(),
	];

	if (pages > 1) {
		parts.push(
			row(
				button({
					id: encodeShopState("page", { ...here, page: page - 1 }, ownerId),
					label: "Previous",
					icon: "previous",
					disabled: page <= 0,
				}),
				button({
					id: encodeShopState("page", { ...here, page: page + 1 }, ownerId),
					label: "Next",
					icon: "next",
					disabled: page >= pages - 1,
				}),
			),
		);
	}

	if (part === "jobs" && employed(balances)) {
		parts.push(row(button({ id: encodeShopState("quit", here, ownerId), label: "Leave my job" })));
	}

	parts.push(partMenu(state, ownerId), ...backToBalance(state, ownerId));
	return containerMessage(container({ category: "economy", parts }));
}

/** Why it cannot be bought now, and where the rest of the money is when they have it. */
function reasonFor(entry: Entry, balances: Balances): FactBlock | undefined {
	if (entry.blocked !== undefined) {
		return { icon: "warning", title: "You cannot get this now", lines: [entry.blocked] };
	}
	const short = entry.price - balances.wallet;
	if (short <= 0) return undefined;
	return {
		icon: "warning",
		title: "You cannot afford this yet",
		lines: [
			`You need ${formatMesos(short, { bold: true })} more`,
			...((balances.bank ?? 0) >= short ? ["Your bank has enough, so withdraw it first"] : []),
		],
	};
}

function priceFact(entry: Entry, balances: Balances): FactBlock {
	const left = balances.wallet - entry.price;
	return {
		icon: "mesos",
		title: "Price",
		lines: [formatMesos(entry.price, { bold: true })],
		small: left >= 0 ? `Leaves ${formatMesos(left)} in your wallet` : `Your wallet has ${formatMesos(balances.wallet)}`,
	};
}

function detail(state: ShopState, balances: Balances, entry: Entry, ownerId: string): ContainerMessage {
	const moved = state.price !== undefined && state.price !== entry.price;
	const mine = entry.owned === true;
	const reason = mine ? undefined : reasonFor(entry, balances);
	const chosen = { ...state, selectedId: entry.id };
	const facts = [...(!mine && entry.price > 0 ? [priceFact(entry, balances)] : []), ...(entry.facts ?? [])];
	const tag = mine ? "This is yours" : entry.tag;
	const act = mine
		? button({
				id: encodeShopState("sell", chosen, ownerId),
				label: `Sell for ${mesosText(entry.refund ?? 0)}`,
				style: ButtonStyle.Danger,
			})
		: button({
				id: encodeShopState("buy", { ...chosen, price: entry.price }, ownerId),
				label:
					entry.price > 0 ? `Buy for ${mesosText(entry.price)}` : state.section === "jobs" ? "Take this job" : "Buy",
				style: ButtonStyle.Success,
				disabled: reason !== undefined,
			});
	const several = (mine ? [] : (entry.bulk ?? [])).map((amount) =>
		button({
			id: encodeShopState(`${BUY_SEVERAL}${String(amount)}`, { ...chosen, price: entry.price }, ownerId),
			label: `Buy ${String(amount)} for ${mesosText(entry.price * amount)}`,
			style: ButtonStyle.Secondary,
			disabled: entry.blocked !== undefined || balances.wallet < entry.price * amount,
		}),
	);
	const improve =
		entry.improve === undefined
			? []
			: [
					button({
						id: encodeShopState("improve", { ...chosen, price: entry.improve }, ownerId),
						label: `Improve for ${mesosText(entry.improve)}`,
						style: ButtonStyle.Success,
						disabled: balances.wallet < entry.improve,
					}),
				];

	return containerMessage(
		container({
			category: "economy",
			parts: [
				text(`## ${entry.emoji} ${entry.name}\n${entry.description}${tag === undefined ? "" : `\n-# ${tag}`}`),
				divider(),
				...facts.map(factPart),
				...(moved ? [text(`The price was ${formatMesos(state.price ?? 0)} when you opened the shop.`)] : []),
				...(facts.length > 0 ? [divider()] : []),
				...(reason !== undefined ? [factPart(reason)] : []),
				row(
					...improve,
					act,
					...several,
					button({ id: encodeShopState("nav", listState(state), ownerId), label: "Back", icon: "previous" }),
				),
			],
		}),
	);
}

/** Leaving asks first, because a job the shop no longer offers cannot be taken again. */
export function quitConfirmScreen(balances: Balances, ownerId: string, state: ShopState): ContainerMessage {
	const retired = JOBS.some((job) => job.name === balances.job && job.retired === true);
	const list = listState(state);
	return containerMessage(
		container({
			category: "economy",
			parts: [
				text(
					`## ${icon("briefcase")} Leave your job as a ${balances.job}?\n` +
						`Until you take another, \`/work\` finds you odd jobs. You keep your job level.` +
						(retired
							? `\n${icon("warning")} Nobody can become a ${balances.job} any more, so you could not come back to it.`
							: ""),
				),
				divider(),
				row(
					button({ id: encodeShopState("quit-yes", list, ownerId), label: "Leave my job", style: ButtonStyle.Danger }),
					button({ id: encodeShopState("nav", list, ownerId), label: "Keep it" }),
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
	const chosen: ShopState = {
		section: state.section === "businesses" ? "businesses" : "houses",
		selectedId: entry.id,
		...origin(state),
	};
	const refund = entry.refund ?? 0;
	const lost = facilitiesPaid([{ businessId: entry.id, facility: balances.facilities?.[entry.id] ?? 0 }]);
	const share =
		entry.fullRefund === true
			? `The whole price, for ${String(DAYS_OF_FULL_SELL_BACK)} days after the economy update`
			: `${String(Math.round(ECONOMY.sellBackShare * 100))}% of its price`;

	return containerMessage(
		container({
			category: "economy",
			parts: [
				text(
					`## ${entry.emoji} Sell ${entry.name}?\nIt stops paying you, and buying it again costs ${formatMesos(entry.price)}.`,
				),
				divider(),
				factPart({
					icon: "moneybag",
					title: "You get",
					lines: [formatMesos(refund, { bold: true })],
					small: share,
				}),
				...(lost > 0
					? [
							factPart({
								icon: "warning",
								title: "This is lost",
								lines: [`What you improved here, which cost ${formatMesos(lost, { bold: true })}`],
								small: "Buying it again starts without it",
							}),
						]
					: []),
				factPart({
					icon: "wallet",
					title: "Your wallet after",
					lines: [formatMesos(balances.wallet + refund, { bold: true })],
				}),
				divider(),
				row(
					button({
						id: encodeShopState("sell-yes", { ...chosen, price: refund }, ownerId),
						label: `Sell for ${mesosText(refund)}`,
						style: ButtonStyle.Danger,
					}),
					button({
						id: encodeShopState("sell-no", chosen, ownerId),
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
	passiveRate = 100,
	now: number = Date.now(),
): Balances {
	const free = jobFreeAt(account.jobChangedAt, now);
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
		bank: account.bank,
		passiveRate,
		prestige: account.prestige ?? 0,
		...(account.opened === false ? { opened: false } : {}),
		ownsHouse: account.house !== null,
		...(account.house !== null ? { houseId: account.house.houseId } : {}),
		ownedBusinessIds: account.businesses.map((business) => business.businessId),
		facilities: Object.fromEntries(account.businesses.map((owned) => [owned.businessId, owned.facility ?? 0])),
		ownedItemIds: account.inventory.filter((entry) => entry.quantity > 0).map((entry) => entry.itemId),
		job: account.job,
		shifts: account.worked,
		jobLevel: account.jobLevel,
		careers: account.careers ?? {},
		...(free === null ? {} : { jobFreeAt: free }),
		hasPet: account.pet !== null,
		...(typeof account.pet?.petId === "string" ? { petId: account.pet.petId } : {}),
		rolesForSale,
		sellBack: sellBacks,
		cosmetics: {
			owned: COSMETICS.filter((cosmetic) => ownsCosmetic(account, cosmetic)).map((cosmetic) => cosmetic.id),
			worn: [account.title, account.style].filter((id) => typeof id === "string"),
		},
		held: Object.fromEntries(account.inventory.map((entry) => [entry.itemId, entry.quantity])),
	};
}
