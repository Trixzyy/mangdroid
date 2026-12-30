import { type GiftChoice } from "@testify/shared";

export const giftChoices: GiftChoice[] = [
	{ kind: "title", id: "fruit_picker", name: "Fruit Picker", max: 1 },
	{ kind: "title", id: "big_spender", name: "Big Spender", max: 1 },
	{ kind: "colour", id: "gilded", name: "Gilded", max: 1 },
	{ kind: "pet", id: "fox", name: "Kitsune", max: 1 },
	{ kind: "pet", id: "phoenix", name: "Phoenix", max: 1 },
	{ kind: "item", id: "mango_smoothie", name: "Mango Smoothie", max: 10 },
	{ kind: "item", id: "vault_lock", name: "Vault Lock", max: 2 },
];
