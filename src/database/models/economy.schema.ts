import { model, Schema } from "mongoose";
import { type Activity, type MoneyIn, type MoneySource } from "@config/moneySources";
import { type MoneySum } from "@database/models/economyDay.schema";

export interface InventoryItem {
	itemId: string;
	name: string;
	emoji: string;
	quantity: number;
	purchasedAt: Date;
	/** Uses left on the tool in hand; absent means a fresh one. Only tools carry it. */
	uses?: number;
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

interface Business {
	businessId: string;
	name: string;
	emoji: string;
	level: number;
	income: number;
	purchasedAt: Date;
	lastCollected: Date | null;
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

/** What an account sent with `/transfer` on one UTC day; kept only while the account is new. */
export interface SentDay {
	day: string;
	total: number;
}

/** What one account did on one UTC day and has not been added to the server's daily records yet. */
export interface WaitingTotals {
	money?: Partial<Record<MoneySource, MoneySum>>;
	did?: Partial<Record<Activity, number>>;
}

/** One day of waiting totals on its way to the daily records, under a random number each record takes once. */
export interface FlushingBatch {
	batch: string;
	day: string;
	totals: WaitingTotals;
}

/** Money that has left this account and is on its way to another, kept until it is known to have arrived. */
export interface OwedNote {
	id: string;
	toId: string;
	amount: number;
	/** What the money is booked as when it arrives. */
	into: MoneyIn;
	/** Set once it is going back to its sender, after which it can no longer be delivered. */
	returning?: boolean;
}

/**
 * Why an account's balance may not change: it was only just made and the server's lock is still to be checked, it is
 * being deleted once its last totals are written, or the server's economy is shut.
 */
export type AccountShut = "opening" | "closing" | "locked";

export interface EconomyAccount {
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
	/** Titles and styles bought, or earned in a way the rest of the account does not show. */
	cosmetics?: string[];
	/** The title and style they chose to wear. */
	title?: string | null;
	style?: string | null;
	sent?: SentDay | null;
	/** Everything below is the money record's own bookkeeping, absent whenever nothing is on its way. */
	waiting?: Record<string, WaitingTotals>;
	flushing?: FlushingBatch;
	owed?: OwedNote[];
	/** Ids of owed notes paid in here whose sender still holds them, so none is paid in twice. */
	settled?: string[];
	/** A new random value whenever `settled` changes, so a payment worked out from an older read is refused. */
	mark?: string;
	shut?: AccountShut;
	/** Set while any of the above needs the writer, which is how it finds the account. */
	unwritten?: boolean;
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

const goalShareSchema = new Schema<GoalShare>(
	{
		week: { type: String, required: true },
		trips: { type: Number, required: true, default: 0 },
		paid: { type: Boolean, required: true, default: false },
	},
	{ _id: false },
);

const owedNoteSchema = new Schema<OwedNote>(
	{
		id: { type: String, required: true },
		toId: { type: String, required: true },
		amount: { type: Number, required: true },
		into: { type: String, required: true },
		returning: { type: Boolean },
	},
	{ _id: false, id: false },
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
		cosmetics: { type: [String], default: [] },
		title: { type: String, default: null },
		style: { type: String, default: null },
		sent: { type: sentDaySchema, default: null },
		waiting: { type: Schema.Types.Mixed },
		flushing: { type: Schema.Types.Mixed },
		owed: { type: [owedNoteSchema], default: undefined },
		settled: { type: [String], default: undefined },
		mark: { type: String },
		shut: { type: String },
		unwritten: { type: Boolean },
	},
	{ timestamps: true },
);

economySchema.index({ guildId: 1, userId: 1 }, { unique: true });
economySchema.index({ guildId: 1, wallet: -1 });
economySchema.index({ guildId: 1, bank: -1 });
// Sparse, since almost every account has none of these almost all of the time.
economySchema.index({ unwritten: 1 }, { sparse: true });
economySchema.index({ "flushing.batch": 1 }, { sparse: true });
economySchema.index({ "owed.id": 1 }, { sparse: true });
economySchema.index({ "owed.toId": 1 }, { sparse: true });

export const Economy = model<EconomyAccount>("Economy", economySchema);
