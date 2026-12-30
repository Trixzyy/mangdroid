import {
	type BOARD_KINDS,
	type SHOP_PARTS,
	type SHOP_SECTIONS,
	type PET_RARITIES,
} from "@lib/economy/economy.constants";
import { type SellBack } from "@lib/economy/rewards.util";

/** What the heist's own message shows; read afresh from the database before every edit. */
export interface HeistView {
	guildId: string;
	leaderId: string;
	stake: number;
	crew: string[];
	/** Who bought gear for the crew, if anybody has. */
	gearBy?: string;
	startsAt: number;
}

export type BoardKind = (typeof BOARD_KINDS)[number];

export type PetRarity = "Common" | "Uncommon" | "Rare" | "Epic" | "Legendary";

export interface PetSpecies {
	id: string;
	name: string;
	description: string;
	price: number;
	emoji: string;
	/** Percent added to work, gathering and scouting pay while the pet is well looked after. */
	boost: number;
	feedCost: number;
	/** Coins an hour, counted as passive income; only epic and legendary pets have one. */
	allowance: number;
	rarity: PetRarity;
}

export type ShopSection = (typeof SHOP_SECTIONS)[number];

export type ShopPart = (typeof SHOP_PARTS)[number];

/** The shop's filter key: `pets.util`'s `PetRarity`, lowercased, as it travels in a custom ID. */
export type PetRarityKey = (typeof PET_RARITIES)[number];

export interface ShopState {
	section: ShopSection;
	/** One level deeper, pets only. */
	rarity?: PetRarityKey;
	selectedId?: string;
	page?: number;
	/** Opened from the balance panel, which the catalogue then offers a way back to. */
	from?: "balance";
	/** What the button said it costs, or sells for, so a price that has changed since is shown and not charged. */
	price?: number;
}

/** A role in the shop's Roles part, as one member sees it. */
export interface RoleForSale {
	roleId: string;
	name: string;
	price: number;
	held: boolean;
	problem: string | null;
}

export interface Balances {
	wallet: number;
	bank?: number;
	/** The server's rate on what property pays, as a percentage. */
	passiveRate?: number;
	/** Their prestige level, which raises what property pays. */
	prestige?: number;
	/** False for somebody with no account here yet, who is shown where to start. */
	opened?: boolean;
	ownsHouse: boolean;
	/** Which house, so it can offer to sell that one specifically. */
	houseId?: string;
	ownedBusinessIds: string[];
	/** How far each business they own has been improved, by its id. */
	facilities?: Record<string, number>;
	ownedItemIds: string[];
	job: string;
	/** Shifts worked in every job together. */
	shifts?: number;
	jobLevel?: number;
	/** Shifts in each profession. */
	careers?: Record<string, number>;
	/** When another job can be taken, while that is still to come. */
	jobFreeAt?: number;
	hasPet: boolean;
	petId?: string;
	rolesForSale: RoleForSale[];
	/** What each house or business they own sells back for, by its id. */
	sellBack?: Record<string, SellBack>;
	/** How many of each item they hold, for items that can only be held a few at a time. */
	held?: Record<string, number>;
	/** Titles and styles they own, and the ones they are wearing. */
	cosmetics?: { owned: readonly string[]; worn: readonly string[] };
	/** Their role whose colours show on their cards while they wear none from here. */
	cardRole?: string;
}

/** Moving money into the bank, or out of it. */
export type MoneyAction = "dep" | "wit";

/** A chooser opened from the balance panel goes back to it; one opened by `/deposit` has nowhere to go back to. */
export type MoneyOrigin = "command" | "balance";
