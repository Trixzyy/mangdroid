import { type Gift, giftBody, GIFT_LIMITS, type GiftChoice } from "@testify/shared";
import { type TFunction } from "i18next";
import { formatNumber } from "@/lib/intl";

export const keyOfGift = ({ kind, id }: Pick<Gift, "kind" | "id">): string => `${kind}:${id}`;

export function maxOfGift(gift: Gift, choices: readonly GiftChoice[]): number {
	if (gift.kind === "mesos") return GIFT_LIMITS.maxMesos;
	return choices.find((choice) => keyOfGift(choice) === keyOfGift(gift))?.max ?? 1;
}

/** Whether it can be sent as it stands, which an empty or oversized amount cannot. */
export function giftReady(gift: Gift | null, choices: readonly GiftChoice[]): gift is Gift {
	return gift !== null && giftBody.safeParse(gift).success && gift.amount <= maxOfGift(gift, choices);
}

/** `Big Spender`, `3 × Padlock` or `50,000 mesos`, as the shop names it. */
export function giftText(gift: Gift, choices: readonly GiftChoice[], t: TFunction): string {
	if (gift.kind === "mesos") return t("gifts.mesosAmount", { amount: gift.amount });
	const name = choices.find((choice) => keyOfGift(choice) === keyOfGift(gift))?.name ?? gift.id;
	return gift.amount === 1 ? name : `${formatNumber(gift.amount)} × ${name}`;
}
