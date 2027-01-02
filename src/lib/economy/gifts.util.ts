import { type IconName } from "@config/icons";
import { type EconomyAccount } from "@database/models/economy.schema";
import { COSMETICS, findCosmetic, ownsCosmetic } from "@lib/economy/cosmetics.util";
import { ALL_PETS, findPet } from "@lib/economy/pets.util";
import { findItem, findShopItem, SHOP_ITEMS } from "@lib/economy/shop.util";
import { formatMesos, formatNumber } from "@lib/format/format.util";
import {
	type Gift,
	GIFT_KINDS,
	GIFT_LIMITS,
	type GiftBlock,
	giftBody,
	type GiftChoice,
	type GiftKind,
	type GiftShown,
	MESOS_GIFT_ID,
} from "@testify/shared";

/** What staff can hand out: everything the shop sells for wearing, keeping or using, and the one item it never sells. */

/** Houses, businesses and jobs are left out, since they go on paying. So is a title that says somebody did something. */
const FOUND_GIFTS = ["golden_mango"];

export const GIFT_CHOICES: readonly GiftChoice[] = [
	...COSMETICS.filter((entry) => entry.price !== undefined).map((entry) => ({
		kind: entry.slot === "title" ? ("title" as const) : ("colour" as const),
		id: entry.id,
		name: entry.name,
		max: 1,
	})),
	...ALL_PETS.map(({ id, name }) => ({ kind: "pet" as const, id, name, max: 1 })),
	...[...SHOP_ITEMS.map(({ id }) => id), ...FOUND_GIFTS].flatMap((id) => {
		const item = findItem(id);
		return item === undefined
			? []
			: [{ kind: "item" as const, id, name: item.name, max: Math.min(GIFT_LIMITS.maxItems, item.maxHeld ?? Infinity) }];
	}),
];

const KIND_WORDS: Record<GiftKind, string> = {
	title: "Title",
	colour: "Colour",
	pet: "Pet",
	item: "Item",
	mesos: "Mesos",
};

/** Named on its own: `Big Spender`, `3 × Padlock` or `50,000 mesos`; null for something that cannot be given. */
export function giftName(gift: Gift): string | null {
	if (gift.kind === "mesos") return gift.id === MESOS_GIFT_ID ? `${formatNumber(gift.amount)} mesos` : null;
	const choice = GIFT_CHOICES.find((entry) => entry.kind === gift.kind && entry.id === gift.id);
	if (choice === undefined || gift.amount > choice.max) return null;
	return gift.amount === 1 ? choice.name : `${String(gift.amount)} × ${choice.name}`;
}

/** Named with what it is, for a sentence: `the title **Big Spender**`. */
export function giftWords(gift: Gift): string {
	const name = giftName(gift) ?? "a prize";
	switch (gift.kind) {
		case "title":
			return `the title **${name}**`;
		case "colour":
			return `the profile colour **${name}**`;
		case "pet":
			return `${findPet(gift.id)?.emoji ?? ""} **${name}**, a pet`;
		case "item":
			return `${findItem(gift.id)?.emoji ?? ""} **${name}**`;
		case "mesos":
			return formatMesos(gift.amount, { bold: true });
	}
}

export const giftShown = (gift: Gift): GiftShown => ({ ...gift, name: giftName(gift) ?? gift.id });

/** The icon a title or colour already has in the shop. */
export const giftIcon = (gift: Gift): IconName =>
	gift.kind === "mesos" ? "moneybag" : (findCosmetic(gift.id)?.icon ?? "box");

/** What it costs in the shop, which somebody who could not use it is paid instead; 0 for what no shop sells. */
export function giftPrice(gift: Gift): number {
	if (gift.kind === "mesos") return gift.amount;
	const price =
		gift.kind === "pet"
			? findPet(gift.id)?.price
			: gift.kind === "item"
				? findShopItem(gift.id)?.price
				: findCosmetic(gift.id)?.price;
	return (price ?? 0) * gift.amount;
}

/** Why this member could not take it, or null when they can. */
export function giftBlock(account: EconomyAccount | null, gift: Gift): GiftBlock | null {
	if (account === null || gift.kind === "mesos") return null;
	if (gift.kind === "pet") return account.pet === null ? null : "hasPet";
	if (gift.kind === "item") {
		const { maxHeld } = findItem(gift.id) ?? {};
		const held = account.inventory.find((entry) => entry.itemId === gift.id)?.quantity ?? 0;
		return maxHeld !== undefined && held + gift.amount > maxHeld ? "full" : null;
	}
	const cosmetic = findCosmetic(gift.id);
	return cosmetic !== undefined && ownsCosmetic(account, cosmetic) ? "owned" : null;
}

/** The whole list as it stands for one member. */
export function giftChoicesFor(account: EconomyAccount | null): GiftChoice[] {
	return GIFT_CHOICES.map((choice) => {
		const blocked = giftBlock(account, { ...choice, amount: 1 });
		return blocked === null ? choice : { ...choice, blocked };
	});
}

/** What a choice in a Discord menu carries, which nobody types by accident. */
const PREFIX = "gift";

export const giftValue = ({ kind, id, amount }: Gift): string => [PREFIX, kind, id, amount].join(":");

/** The gift picked from a menu; null for words somebody typed, and for one that cannot be given. */
export function giftFrom(value: string): Gift | null {
	const [prefix, kind, id, amount, ...rest] = value.trim().split(":");
	if (prefix !== PREFIX || rest.length > 0) return null;
	const read = giftBody.safeParse({ kind, id, amount: Number(amount) });
	return read.success && giftName(read.data) !== null ? read.data : null;
}

export const giftLabel = (gift: Gift): string =>
	gift.kind === "mesos" ? (giftName(gift) ?? "") : `${KIND_WORDS[gift.kind]}: ${giftName(gift) ?? ""}`;

/** A number in front asks for that many: `3 padlock`, or `50000` for mesos. */
function asked(typed: string): { amount: number | null; words: string } {
	const text = typed.trim().toLowerCase();
	const [, digits, rest = ""] = /^(\d[\d,.]*)\s*(.*)$/.exec(text) ?? [];
	return digits === undefined
		? { amount: null, words: text }
		: { amount: Number(digits.replace(/[,.]/g, "")), words: rest.trim() };
}

const holdsAmount = (choice: GiftChoice, amount: number | null): boolean =>
	amount === null || (choice.kind === "item" && amount >= 1 && amount <= choice.max);

const mesosGift = (amount: number | null): Gift | null =>
	amount !== null && amount >= 1 && amount <= GIFT_LIMITS.maxMesos
		? { kind: "mesos", id: MESOS_GIFT_ID, amount }
		: null;

/** What fits the words typed so far. */
export function giftSuggestions(typed: string, kinds: readonly GiftKind[] = GIFT_KINDS): Gift[] {
	const { amount, words } = asked(typed);
	const money = MESOS_GIFT_ID.startsWith(words) ? mesosGift(amount) : null;
	const listed = GIFT_CHOICES.filter(
		(choice) =>
			`${KIND_WORDS[choice.kind]} ${choice.name}`.toLowerCase().includes(words) && holdsAmount(choice, amount),
	).map(({ kind, id }) => ({ kind, id, amount: amount ?? 1 }));

	return [...(money === null ? [] : [money]), ...listed].filter((gift) => kinds.includes(gift.kind));
}

/** The one gift these words name in full, such as `bob`, `pet bob` or `3 padlock`; null for anything less certain. */
export function giftNamed(typed: string, kinds: readonly GiftKind[] = GIFT_KINDS): Gift | null {
	const { amount, words } = asked(typed.replace(/[:×]/g, " "));
	const wanted = words.replace(/\s+/g, " ");
	if (wanted === MESOS_GIFT_ID) return kinds.includes("mesos") ? mesosGift(amount) : null;

	const matches = GIFT_CHOICES.filter((choice) => {
		const [name, kind] = [choice.name.toLowerCase(), KIND_WORDS[choice.kind].toLowerCase()];
		return [name, `${kind} ${name}`, `${name} ${kind}`].includes(wanted) && holdsAmount(choice, amount);
	}).filter(({ kind }) => kinds.includes(kind));
	const [only] = matches;
	return only === undefined || matches.length > 1 ? null : { kind: only.kind, id: only.id, amount: amount ?? 1 };
}
