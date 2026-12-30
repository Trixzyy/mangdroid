import { model, Schema } from "mongoose";
import { bookFields, type Bookkeeping, indexBook } from "@database/models/moneyBook.schema";

export interface InventoryItem {
	itemId: string;
	name: string;
	emoji: string;
	quantity: number;
	purchasedAt: Date;
	/** Uses left on the tool in hand; absent means a fresh one. Only tools carry it. */
	uses?: number;
	/** Kits used on the tool in hand, which starts again with the next one. */
	repairs?: number;
}

/** A stack of one kind of catch, waiting to be sold. */
export interface BagStack {
	itemId: string;
	quantity: number;
}

export interface House {
	houseId: string;
	name: string;
	emoji: string;
	value: number;
	purchasedAt: Date;
}

export interface Business {
	businessId: string;
	name: string;
	emoji: string;
	level: number;
	income: number;
	/** The price paid; absent on one bought before it was stored, which counts at its shop price. */
	value?: number;
	/** How far it has been improved, up to 2; absent on one that never was. `level` is older and means nothing. */
	facility?: number;
	purchasedAt: Date;
	lastCollected: Date | null;
}

export interface PetTrip {
	leftAt: Date;
	welcomed: boolean;
	/** The id of the place it was sent to. */
	place: string;
	/** How much of its effect it was giving when it left, which is how much of a full haul it brings. */
	strength: number;
}

export interface Pet {
	petId: string | null;
	name: string | null;
	type: string | null;
	emoji: string | null;
	happiness: number;
	hunger: number;
	purchasedAt: Date | null;
	lastFed: Date | null;
	lastWalked: Date | null;
	/** The last trip it was sent on, and whether its owner has seen it home; added later. */
	trip?: PetTrip | null;
	/** Given or won rather than bought, so rehoming it pays nothing. */
	gift?: boolean;
}

/** Today's quests: which were picked, how far each kind of task has got, and which were paid. */
export interface QuestDay {
	/** The UTC day, as `YYYY-MM-DD`. */
	day: string;
	ids: string[];
	progress: Record<string, number>;
	claimed: string[];
	/** Whether the bonus for claiming every quest was paid. */
	bonus: boolean;
	/** The quests swapped away that day. */
	swapped?: string[];
}

export interface EarnedAchievement {
	id: string;
	at: Date;
}

/** How often one kind of catch was found, and the biggest of them. */
export interface CollectionEntry {
	count: number;
	best: number;
}

/** A drink in effect: the luck it adds, and how many more casts or hunts it lasts. */
export interface LuckBoost {
	itemId: string;
	luck: number;
	left: number;
}

/** One member's trips towards a week's server goal, and whether their share of it was paid. */
export interface GoalShare {
	/** The Monday the week starts on, as `YYYY-MM-DD`. */
	week: string;
	trips: number;
	paid: boolean;
}

/** What one member put into a town contract: how much into each part, how many actions counted, and what they were paid. */
export interface ContractShare {
	/** The day the contract opened, as `YYYY-MM-DD`. */
	turn: string;
	parts: Record<string, number>;
	actions: number;
	/** How many people's worth of the reward they have claimed; more may help after that. */
	paidFor: number;
}

/** One try at getting back what a robbery took. It names nobody; the button on the robbery's message does. */
export interface Revenge {
	id: string;
	until: Date;
}

/** What an account sent with `/transfer` on one UTC day; kept only while the account is new. */
export interface SentDay {
	day: string;
	total: number;
}

/**
 * Why an account's balance may not change: it was only just made and the server's lock is still to be checked, it is
 * being deleted once its last totals are written, or the server's economy is shut.
 */
export type AccountShut = "opening" | "closing" | "locked";

/** The task a shift left behind, with its answer, which no button ever carries. */
export interface JobTask {
	id: string;
	kind: "road" | "van" | "bug" | "output" | "remedy" | "course" | "patrol" | "tracks" | "fault";
	/** Which option is right, or -1 where every option goes somewhere. */
	answer: number;
	/** The right option in words, for telling somebody who missed it. */
	right: string;
	/** What the shift paid, which the extra is a share of. */
	pay: number;
	until: Date;
}

export interface EconomyAccount extends Bookkeeping {
	guildId: string;
	userId: string;
	wallet: number;
	bank: number;
	worked: number;
	gambled: number;
	begged: number;
	dailyStreak: number;
	lastDaily: Date | null;
	hoursWorked: number;
	lastWorked: Date | null;
	commandsRan: number;
	moderated: number;
	inventory: InventoryItem[];
	job: string;
	jobLevel: number;
	house: House | null;
	businesses: Business[];
	robberySuccess: number;
	robberyFailed: number;
	lastRobbed: Date | null;
	lastRobbedBy: string | null;
	/** Tries at taking stolen money back that are still open; added later, so absent on older records. */
	revenges?: Revenge[];
	heistSuccess: number;
	heistFailed: number;
	lastHeist: Date | null;
	lastBegged: Date | null;
	pet: Pet | null;
	/** The clock hour of the last passive income payout; added later, so absent on older records. */
	incomeHour?: number;
	/** The last economy command they ran here; passive income lands for a day after it. Absent on older records. */
	lastActive?: Date | null;
	/** Which conversion this record has had (`ECONOMY_VERSION`); absent before the Stage 7 rebalance. */
	economyVersion?: number;
	/** When the record was converted, which starts the window for selling an older property back in full. */
	convertedAt?: Date | null;
	/** What the conversion paid into the bank for Bank Upgrades, shown once on the balance panel. */
	upgradeRefund?: number;
	/** Catches waiting to be sold; added later, so absent on older records. */
	bag?: BagStack[];
	/** Bait from scouting; each cast uses one and catches no junk. */
	bait?: number;
	lastFished?: Date | null;
	/** Shifts worked in each profession, by the job's id. */
	careers?: Record<string, number>;
	/** When they last took a job. */
	jobChangedAt?: Date | null;
	/** Repair kits held, and the UTC day one was last used on this account's tools, whoever used it. */
	kits?: number;
	repairedOn?: string | null;
	/** When a Coffee break last let a shift start early. */
	earlyShift?: Date | null;
	task?: JobTask | null;
	/** Where they cast, by the spot's id; the pier until they pick another. */
	fishSpot?: string;
	/** When their boat ticket runs out. */
	boatUntil?: Date | null;
	lastHunted?: Date | null;
	lastScouted?: Date | null;
	/** When a scouting trip was offered and not yet chosen, so one trip pays once. */
	scoutOffered?: Date | null;
	/** The places that trip offered, so nothing else can be claimed for it. */
	scoutPlaces?: string[];
	/** Every kind of catch found so far, by id; added later, so absent until the next catch. */
	catchLog?: Record<string, CollectionEntry>;
	luckBoost?: LuckBoost | null;
	/** Added with quests, so absent on older records. */
	quests?: QuestDay | null;
	/** Lifetime counts of each kind of task, which achievements read. */
	deeds?: Record<string, number>;
	achievements?: EarnedAchievement[];
	/** Times they gave up their money and properties for a lasting boost. */
	prestige?: number;
	/** Their part in the server's goal, for the week they last made a trip in; added later, like everything below. */
	goal?: GoalShare | null;
	/** The week before that one, so a share can still be claimed once a new week has begun. */
	lastGoal?: GoalShare | null;
	/** The first steps already paid, by id. */
	firstSteps?: string[];
	/** Their part in the town contract, and in the one before it. */
	contract?: ContractShare | null;
	lastContract?: ContractShare | null;
	/** Titles and styles bought, or earned in a way the rest of the account does not show. */
	cosmetics?: string[];
	/** The giveaways whose prize has reached this account, so none arrives twice. */
	received?: string[];
	/** The title and style they chose to wear. */
	title?: string | null;
	style?: string | null;
	sent?: SentDay | null;
	/** Everything below is the money record's own bookkeeping, absent whenever nothing is on its way. */
	shut?: AccountShut;
	/** The payout it was opened for, until it is known that the payout had not ended by then. */
	openedFor?: string;
	createdAt: Date;
	updatedAt: Date;
}

const inventoryItemSchema = new Schema<InventoryItem>(
	{
		itemId: { type: String, required: true },
		name: { type: String, required: true },
		emoji: { type: String, required: true, default: "📦" },
		quantity: { type: Number, required: true, default: 1 },
		purchasedAt: { type: Date, required: true, default: Date.now },
		uses: { type: Number },
		repairs: { type: Number },
	},
	{ _id: false },
);

const bagStackSchema = new Schema<BagStack>(
	{
		itemId: { type: String, required: true },
		quantity: { type: Number, required: true, default: 1 },
	},
	{ _id: false },
);

const houseSchema = new Schema<House>(
	{
		houseId: { type: String, required: true },
		name: { type: String, required: true },
		emoji: { type: String, required: true, default: "🏠" },
		value: { type: Number, required: true, default: 0 },
		purchasedAt: { type: Date, required: true, default: Date.now },
	},
	{ _id: false },
);

const businessSchema = new Schema<Business>(
	{
		businessId: { type: String, required: true },
		name: { type: String, required: true },
		emoji: { type: String, required: true, default: "🏢" },
		level: { type: Number, required: true, default: 1 },
		income: { type: Number, required: true, default: 0 },
		value: { type: Number },
		facility: { type: Number },
		purchasedAt: { type: Date, required: true, default: Date.now },
		lastCollected: { type: Date, default: null },
	},
	{ _id: false },
);

const petSchema = new Schema<Pet>(
	{
		petId: { type: String, default: null },
		name: { type: String, default: null },
		type: { type: String, default: null },
		emoji: { type: String, default: null },
		happiness: { type: Number, required: true, default: 100 },
		hunger: { type: Number, required: true, default: 100 },
		purchasedAt: { type: Date, default: null },
		lastFed: { type: Date, default: null },
		lastWalked: { type: Date, default: null },
		trip: { type: Schema.Types.Mixed, default: null },
		gift: { type: Boolean },
	},
	{ _id: false },
);

const questDaySchema = new Schema<QuestDay>(
	{
		day: { type: String, required: true },
		ids: { type: [String], default: [] },
		progress: { type: Schema.Types.Mixed, default: {} },
		claimed: { type: [String], default: [] },
		bonus: { type: Boolean, default: false },
		swapped: { type: [String], default: undefined },
	},
	{ _id: false, minimize: false },
);

const achievementSchema = new Schema<EarnedAchievement>(
	{
		id: { type: String, required: true },
		at: { type: Date, required: true, default: Date.now },
	},
	{ _id: false },
);

const luckBoostSchema = new Schema<LuckBoost>(
	{
		itemId: { type: String, required: true },
		luck: { type: Number, required: true },
		left: { type: Number, required: true },
	},
	{ _id: false },
);

const sentDaySchema = new Schema<SentDay>(
	{
		day: { type: String, required: true },
		total: { type: Number, required: true, default: 0 },
	},
	{ _id: false },
);

const revengeSchema = new Schema<Revenge>(
	{
		id: { type: String, required: true },
		until: { type: Date, required: true },
	},
	{ _id: false },
);

const goalShareSchema = new Schema<GoalShare>(
	{
		week: { type: String, required: true },
		trips: { type: Number, required: true, default: 0 },
		paid: { type: Boolean, required: true, default: false },
	},
	{ _id: false },
);

const economySchema = new Schema<EconomyAccount>(
	{
		guildId: { type: String, required: true },
		userId: { type: String, required: true },
		wallet: { type: Number, required: true, default: 0 },
		bank: { type: Number, required: true, default: 0 },
		worked: { type: Number, required: true, default: 0 },
		gambled: { type: Number, required: true, default: 0 },
		begged: { type: Number, required: true, default: 0 },
		dailyStreak: { type: Number, required: true, default: 0 },
		lastDaily: { type: Date, default: null },
		hoursWorked: { type: Number, required: true, default: 0 },
		lastWorked: { type: Date, default: null },
		commandsRan: { type: Number, required: true, default: 0 },
		moderated: { type: Number, required: true, default: 0 },
		inventory: { type: [inventoryItemSchema], required: true, default: [] },
		job: { type: String, required: true, default: "Unemployed" },
		jobLevel: { type: Number, required: true, default: 0 },
		house: { type: houseSchema, default: null },
		businesses: { type: [businessSchema], required: true, default: [] },
		robberySuccess: { type: Number, required: true, default: 0 },
		robberyFailed: { type: Number, required: true, default: 0 },
		lastRobbed: { type: Date, default: null },
		lastRobbedBy: { type: String, default: null },
		revenges: { type: [revengeSchema], default: [] },
		heistSuccess: { type: Number, required: true, default: 0 },
		heistFailed: { type: Number, required: true, default: 0 },
		lastHeist: { type: Date, default: null },
		lastBegged: { type: Date, default: null },
		pet: { type: petSchema, default: null },
		incomeHour: { type: Number },
		lastActive: { type: Date, default: null },
		economyVersion: { type: Number },
		convertedAt: { type: Date, default: null },
		upgradeRefund: { type: Number, default: 0 },
		bag: { type: [bagStackSchema], default: [] },
		bait: { type: Number, default: 0 },
		lastFished: { type: Date, default: null },
		careers: { type: Schema.Types.Mixed },
		jobChangedAt: { type: Date, default: null },
		kits: { type: Number, default: 0 },
		repairedOn: { type: String, default: null },
		earlyShift: { type: Date, default: null },
		task: { type: Schema.Types.Mixed, default: null },
		fishSpot: { type: String, default: undefined },
		boatUntil: { type: Date, default: null },
		lastHunted: { type: Date, default: null },
		lastScouted: { type: Date, default: null },
		scoutOffered: { type: Date, default: null },
		scoutPlaces: { type: [String], default: [] },
		catchLog: { type: Schema.Types.Mixed },
		luckBoost: { type: luckBoostSchema, default: null },
		quests: { type: questDaySchema, default: null },
		deeds: { type: Schema.Types.Mixed },
		achievements: { type: [achievementSchema], default: [] },
		prestige: { type: Number, default: 0 },
		goal: { type: goalShareSchema, default: null },
		lastGoal: { type: goalShareSchema, default: null },
		firstSteps: { type: [String], default: undefined },
		contract: { type: Schema.Types.Mixed, default: null },
		lastContract: { type: Schema.Types.Mixed, default: null },
		cosmetics: { type: [String], default: [] },
		received: { type: [String], default: undefined },
		title: { type: String, default: null },
		style: { type: String, default: null },
		sent: { type: sentDaySchema, default: null },
		shut: { type: String },
		openedFor: { type: String },
		...bookFields(),
	},
	{ timestamps: true },
);

economySchema.index({ guildId: 1, userId: 1 }, { unique: true });
economySchema.index({ guildId: 1, wallet: -1 });
economySchema.index({ guildId: 1, bank: -1 });
indexBook(economySchema);

export const Economy = model<EconomyAccount>("Economy", economySchema);
