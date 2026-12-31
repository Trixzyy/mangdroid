import { LUCK, STARTER_ROD_USES } from "@config/constants";

interface ShopItem {
	id: string;
	name: string;
	description: string;
	price: number;
	category: "tools" | "protection" | "luck";
	emoji: string;
	usable: boolean;
	/** The most one member can hold at once. */
	maxHeld?: number;
	/** Holding more than one does nothing, so the shop does not offer several. */
	oneIsEnough?: true;
}

interface HouseItem {
	id: string;
	name: string;
	description: string;
	price: number;
	income: number;
	emoji: string;
}

interface BusinessItem {
	id: string;
	name: string;
	description: string;
	price: number;
	income: number;
	emoji: string;
}

interface JobItem {
	id: string;
	name: string;
	description: string;
	basePay: number;
	/** What a shift asks beside turning up. */
	task?: string;
	/** Items that have to be held when the job is taken. */
	requirements: string[];
	/** Items of which one has to be held, with the words for them. */
	anyOf?: { itemIds: readonly string[]; words: string };
	/** Shifts worked in any job before this one can be taken. */
	shifts?: number;
	/** No longer offered; whoever has it keeps it and its pay until they take another. */
	retired?: true;
	emoji: string;
}

export const SHOP_ITEMS: readonly ShopItem[] = [
	{
		id: "fishing_rod",
		name: "Fishing Rod",
		description: "Lasts 60 casts with `/gather fish`",
		price: 2500,
		category: "tools",
		emoji: "🎣",
		usable: true,
	},
	{
		id: "carbon_rod",
		name: "Carbon Rod",
		description: "Lasts 200 casts and catches rarer fish",
		price: 12_000,
		category: "tools",
		emoji: "🎏",
		usable: true,
	},
	{
		id: "laptop",
		name: "Laptop",
		description: "Needed to work as a Programmer or a Doctor",
		price: 5000,
		category: "tools",
		emoji: "💻",
		usable: false,
		oneIsEnough: true,
	},
	{
		id: "hunting_rifle",
		name: "Hunting Rifle",
		description: "Lasts 40 hunts with `/gather hunt`",
		price: 7500,
		category: "tools",
		emoji: "🏹",
		usable: true,
	},
	{
		id: "padlock",
		name: "Padlock",
		description: "Protects your wallet from robberies (one-time use)",
		price: 1000,
		category: "protection",
		emoji: "🔒",
		usable: false,
	},
	{
		id: "vault_lock",
		name: "Vault Lock",
		description: "Blocks one bounty raid on your bank when you press it in time (hold up to 2)",
		price: 15_000,
		category: "protection",
		emoji: "🛡️",
		usable: false,
		maxHeld: 2,
	},
	{
		id: "mango_smoothie",
		name: "Mango Smoothie",
		description: `+${String(LUCK.smoothie.luck)} luck for your next ${String(LUCK.smoothie.uses)} casts or hunts`,
		price: LUCK.smoothie.price,
		category: "luck",
		emoji: "🥤",
		usable: true,
	},
];

/** Things the shop never sells: they are found, or given to somebody new. */
export const FOUND_ITEMS: readonly Omit<ShopItem, "price" | "category">[] = [
	{
		id: "golden_mango",
		name: "Golden Mango",
		description: `+${String(LUCK.goldenMango.luck)} luck for your next ${String(LUCK.goldenMango.uses)} casts or hunts. No shop sells it.`,
		emoji: "🥭",
		usable: true,
	},
	{
		id: "starter_rod",
		name: "Starter Rod",
		description: `Lasts ${String(STARTER_ROD_USES)} casts with \`/gather fish\`. A gift for your first job. No shop sells it.`,
		emoji: "🎣",
		usable: true,
	},
];

export const HOUSES: readonly HouseItem[] = [
	{
		id: "small_apartment",
		name: "Small Apartment",
		description: "A modest place to call home",
		price: 25_000,
		income: 60,
		emoji: "🏢",
	},
	{
		id: "suburban_house",
		name: "Suburban House",
		description: "A comfortable home in the suburbs",
		price: 75_000,
		income: 160,
		emoji: "🏡",
	},
	{
		id: "beach_house",
		name: "Beach House",
		description: "A beautiful house with ocean views",
		price: 150_000,
		income: 300,
		emoji: "🏖️",
	},
	{
		id: "mansion",
		name: "Mansion",
		description: "A luxury home with all amenities",
		price: 500_000,
		income: 700,
		emoji: "🏰",
	},
];

export const BUSINESSES: readonly BusinessItem[] = [
	{
		id: "coffee_shop",
		name: "Coffee Shop",
		description: "A small café with regulars who never leave",
		price: 50_000,
		income: 110,
		emoji: "☕",
	},
	{
		id: "restaurant",
		name: "Restaurant",
		description: "A kitchen that earns while you are away",
		price: 150_000,
		income: 300,
		emoji: "🍽️",
	},
	{
		id: "supermarket",
		name: "Supermarket",
		description: "Always open, always busy",
		price: 300_000,
		income: 550,
		emoji: "🛒",
	},
	{
		id: "tech_company",
		name: "Tech Company",
		description: "Nobody is sure what it makes, but it sells",
		price: 1_000_000,
		income: 1_300,
		emoji: "📱",
	},
];

export const JOBS: readonly JobItem[] = [
	{
		id: "cashier",
		name: "Cashier",
		description: "Entry level job with minimal requirements",
		basePay: 250,
		retired: true,
		requirements: [],
		emoji: "💰",
	},
	{
		id: "delivery_driver",
		name: "Delivery Driver",
		description: "Deliver goods around the city",
		task: "Choose your road: a sure tip, a bigger gamble, or bait",
		basePay: 400,
		requirements: [],
		emoji: "🚚",
	},
	{
		id: "programmer",
		name: "Programmer",
		description: "Write code for companies",
		task: "Find the bug. Get it right for 75% more",
		basePay: 800,
		requirements: ["laptop"],
		emoji: "💻",
	},
	{
		id: "ranger",
		name: "Ranger",
		description: "Look after the river and the forest",
		task: "Choose the river or the forest, and bring back a catch",
		basePay: 1250,
		shifts: 10,
		requirements: [],
		anyOf: {
			itemIds: ["starter_rod", "fishing_rod", "carbon_rod", "hunting_rifle"],
			words: "a fishing rod or a hunting rifle",
		},
		emoji: "🏕️",
	},
	{
		id: "mechanic",
		name: "Mechanic",
		description: "Keep everybody's tools going",
		task: "Get a repair kit, for your own rod or rifle or a friend's",
		basePay: 1300,
		shifts: 10,
		requirements: [],
		emoji: "🔧",
	},
	{
		id: "doctor",
		name: "Doctor",
		description: "Save lives, earn big",
		task: "Match the remedy. Get it right for 10% more",
		basePay: 1500,
		shifts: 10,
		requirements: ["laptop"],
		emoji: "👨‍⚕️",
	},
];

export function findShopItem(id: string): ShopItem | undefined {
	return SHOP_ITEMS.find((item) => item.id === id);
}

/** Any item somebody can hold, sold or only found. */
export function findItem(id: string): Omit<ShopItem, "price" | "category"> | undefined {
	return findShopItem(id) ?? FOUND_ITEMS.find((item) => item.id === id);
}

export function findHouse(id: string): HouseItem | undefined {
	return HOUSES.find((house) => house.id === id);
}

export function findBusiness(id: string): BusinessItem | undefined {
	return BUSINESSES.find((business) => business.id === id);
}

export function findJob(id: string): JobItem | undefined {
	return JOBS.find((job) => job.id === id);
}
