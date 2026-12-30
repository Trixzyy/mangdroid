import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { PermissionsBitField } from "discord.js";
import mongoose from "mongoose";
import { setAccount } from "../../helpers/economyAccount";
import { booksOf, gapsIn, leftovers, NO_GAPS } from "../../helpers/moneyRecord";
import { describeWithMongo } from "../../helpers/mongo";
import { addToStash } from "../../helpers/stash";
import beg from "@commands/economy/beg.command";
import pet from "@commands/economy/pet.command";
import transferCommand from "@commands/economy/transfer.command";
import work from "@commands/economy/work.command";
import { ECONOMY, PET_TRIPS } from "@config/constants";
import {
	ACTIVITY_OF_DEED,
	HELD_ONLY_SOURCES,
	type HeldSource,
	MONEY_SOURCES,
	type MoneySource,
	PAIRED_SOURCES,
} from "@config/moneySources";
import { Economy } from "@database/models/economy.schema";
import { ActivityDay, MoneyDay } from "@database/models/economyDay.schema";
import { Lottery } from "@database/models/lottery.schema";
import {
	addBusiness,
	addInventoryItem,
	adjustBank,
	adjustWallet,
	buyBoatTicket,
	buyCosmetic,
	claimContractShare,
	claimGoalShare,
	deleteAccount,
	fillSlot,
	findAccount,
	getOrCreateAccount,
	grantAchievement,
	grantFirstStep,
	improveBusiness,
	saveTask,
	settleTask,
	payHourlyIncome,
	removeBusiness,
	sellHouse,
} from "@database/repositories/economyRepository";
import { readWealth } from "@database/repositories/economySnapshotRepository";
import { refundHeist } from "@database/repositories/heistRepository";
import { deleteLottery, saveLottery } from "@database/repositories/lotteryRepository";
import { writeWaitingTotals } from "@database/repositories/moneyRepository";
import { refundRetiredCasino } from "@database/repositories/retiredCasinoRepository";
import { saveShopRole } from "@database/repositories/shopRoleRepository";
import treasure from "@events/message/treasureDrops.event";
import { runLotteryDraws } from "@jobs/lotteryDraw.util";
import type * as EconomyLib from "@lib/economy";
import { beginRaid, joinRaidAs, placeBounty, playRaid } from "@lib/economy/bountyActions.util";
import { claimDaily } from "@lib/economy/economyActions.util";
import { finishScout, sellStack } from "@lib/economy/gatherActions.util";
import { PLANTATION_PLACE } from "@lib/economy/gathering.util";
import { handPrize } from "@lib/economy/giftActions.util";
import { beginHeist, buyGear, joinHeist, playHeist } from "@lib/economy/heistActions.util";
import { buyTickets } from "@lib/economy/lotteryCard.util";
import { changeMoney } from "@lib/economy/memberActions.util";
import { feedPet, seePetHome } from "@lib/economy/petActions.util";
import { claimQuest, takePrestige } from "@lib/economy/questActions.util";
import { type Deed, findQuest, QUEST_POOL, questDay } from "@lib/economy/quests.util";
import { ROBBERY_SCENES } from "@lib/economy/robbery.util";
import { robMember } from "@lib/economy/robberyActions.util";
import { buyShopRole } from "@lib/economy/shopRoles.util";
import {
	createMockClient,
	createMockGuild,
	createMockInteraction,
	createMockMessage,
	createMockSubcommandInteraction,
	createMockUser,
} from "@tests/helpers/mocks";

jest.mock("@database/repositories/treasureRepository", () => ({
	...jest.requireActual<object>("@database/repositories/treasureRepository"),
	getTreasureConfig: jest.fn(() =>
		Promise.resolve({ isEnabled: true, minMessages: 1, maxMessages: 1, minAmount: 50, maxAmount: 50, cooldownMs: 0 }),
	),
}));

const GUILD = "900000000000000001";
const VIP = "300000000000000001";
const CHANNEL = "400000000000000001";
const [ALICE, BOB, CAROL] = ["100000000000000001", "100000000000000002", "100000000000000003"] as const;
const client = createMockClient({ channels: { fetch: jest.fn(() => Promise.resolve(null)) } } as never);
const bob = createMockUser({ id: BOB, username: "bob", displayName: "Bob" });
const guild = createMockGuild({ id: GUILD });

const as = (id: string) => ({
	user: createMockUser({ id, username: `user${id.at(-1) ?? ""}` }),
	guild,
	guildId: GUILD,
});
const fund = async (id: string, amount: number): Promise<void> => {
	await adjustWallet(GUILD, id, amount, "staff-added");
};
const walletOf = async (id: string): Promise<number> => (await findAccount(GUILD, id))?.wallet ?? 0;

async function robbery(scene: string, amount: number): Promise<void> {
	const rule = ROBBERY_SCENES.find((entry: EconomyLib.SceneRule) => entry.scene === scene);
	await Economy.updateOne({ guildId: GUILD, userId: ALICE }, { $set: { lastRobbed: null } }).exec();
	await robMember({ guildId: GUILD, robber: as(ALICE).user, target: bob }, "normal", Date.now(), () => ({
		rule: rule!,
		amount,
		line: "{target} {amount}",
	}));
}

async function visit(place: string, rolls: number[]): Promise<void> {
	const at = new Date();
	await setAccount(GUILD, ALICE, { scoutOffered: at, scoutPlaces: [place] });
	await finishScout(GUILD, ALICE, place, at, () => rolls.shift() ?? 0);
}

function roleShop(refuses: boolean): [never, never] {
	const role = {
		id: VIP,
		name: "VIP",
		position: 2,
		managed: false,
		permissions: new PermissionsBitField(),
	};
	const me = { roles: { highest: { position: 10 } }, permissions: new PermissionsBitField(PermissionsBitField.All) };
	const shop = {
		id: GUILD,
		ownerId: "1",
		roles: { cache: new Map([[role.id, role]]), everyone: { id: GUILD } },
		members: { me },
	};
	const add = (): Promise<void> => (refuses ? Promise.reject(new Error("50013")) : Promise.resolve());
	return [shop as never, { id: ALICE, roles: { cache: new Map(), add } } as never];
}

/** Every way money moves, through the function the bot itself uses, with the sources each one must book. */
const PATHS: [name: string, sources: MoneySource[], run: () => Promise<unknown>][] = [
	["opening an account", ["starting-money"], () => getOrCreateAccount(GUILD, ALICE)],
	[
		"the old Bank Upgrade refund",
		["upgrade-refund"],
		async () => {
			const inventory = [
				{ itemId: "bank_upgrade", name: "Bank Upgrade", emoji: "🏦", quantity: 2, purchasedAt: new Date() },
			];
			await Economy.collection.insertOne({ guildId: GUILD, userId: ALICE, wallet: 0, bank: 0, inventory });
			await findAccount(GUILD, ALICE);
		},
	],
	["/work", ["shift"], () => work.run?.(createMockInteraction({ overrides: as(ALICE) }), client) ?? Promise.resolve()],
	[
		"a task on a shift",
		["shift-extra"],
		async () => {
			await getOrCreateAccount(GUILD, ALICE);
			const until = new Date(Date.now() + 60_000);
			await saveTask(GUILD, ALICE, { id: "a", kind: "bug", answer: 0, right: "Line 1", pay: 800, until });
			await settleTask(GUILD, ALICE, "a", new Date(), { mesos: 600, bait: 0 });
		},
	],
	["/daily", ["daily"], () => claimDaily(GUILD, ALICE)],
	[
		"/beg",
		["beg"],
		async () => {
			jest.spyOn(Math, "random").mockReturnValue(0.99);
			await beg.run?.(createMockInteraction({ overrides: as(ALICE) }), client);
			jest.mocked(Math.random).mockRestore();
		},
	],
	[
		"selling a catch",
		["catch-sold"],
		async () => {
			await setAccount(GUILD, ALICE, { bag: [{ itemId: "salmon", quantity: 3 }] });
			await sellStack(GUILD, ALICE, "salmon");
		},
	],
	["a scouting trip", ["scout-trip"], () => visit("park", [0.5, 0.5, 0.5])],
	[
		"mesos a pet brings home",
		["pet-trip"],
		async () => {
			const leftAt = new Date(Date.now() - PET_TRIPS.awayMs);
			const trip = { leftAt, welcomed: false, place: "town_square", strength: 1 };
			const pet = { petId: "dog", name: null, type: null, emoji: null, happiness: 100, hunger: 100 };
			const dates = { purchasedAt: leftAt, lastFed: leftAt, lastWalked: leftAt };
			await setAccount(GUILD, ALICE, { pet: { ...pet, ...dates, trip } });
			await seePetHome(GUILD, ALICE);
		},
	],
	["a haul at the plantation", ["plantation"], () => visit(PLANTATION_PLACE.id, [0.99, 0.5])],
	[
		"being robbed at the plantation",
		["stash-robbed"],
		async () => {
			await fund(ALICE, 10_000);
			await visit(PLANTATION_PLACE.id, [0.1]);
		},
	],
	[
		"a catch Mango takes at the plantation",
		[],
		async () => {
			await setAccount(GUILD, ALICE, { wallet: 0, bag: [{ itemId: "salmon", quantity: 30 }] });
			await visit(PLANTATION_PLACE.id, [0.1]);
		},
	],
	[
		"finding the plantation's stash",
		["stash-found"],
		async () => {
			await addToStash(GUILD, 50_000, "stash-catch");
			await visit(PLANTATION_PLACE.id, [0, 0.5]);
		},
	],
	[
		"a daily quest and the bonus for the last one",
		["quest", "quest-bonus"],
		async () => {
			const day = questDay(Date.now());
			const id = QUEST_POOL[0]?.id ?? "";
			const quest = findQuest(id);
			const progress = { [quest?.deed ?? ""]: quest?.target ?? 0 };
			await setAccount(GUILD, ALICE, { quests: { day, ids: [id], progress, claimed: [], bonus: false } });
			await claimQuest(GUILD, ALICE, id);
		},
	],
	[
		"a share of the weekly goal",
		["weekly-goal"],
		async () => {
			await setAccount(GUILD, ALICE, { goal: { week: "2026-12-28", trips: 10, paid: false } });
			await claimGoalShare(GUILD, ALICE, "2026-12-28", 10, 1000, "title");
		},
	],
	[
		"a share of a town contract",
		["town-contract"],
		async () => {
			await setAccount(GUILD, ALICE, { contract: { turn: "2026-12-28", parts: { fish: 3 }, actions: 3, paidFor: 0 } });
			await claimContractShare(GUILD, ALICE, "2026-12-28", { from: 0, to: 4 }, { mesos: 2_000, bait: 5 });
		},
	],
	[
		"an achievement",
		["achievement"],
		async () => {
			await getOrCreateAccount(GUILD, ALICE);
			await grantAchievement(GUILD, ALICE, "first-shift", 200, new Date());
		},
	],
	[
		"a first step",
		["first-step"],
		async () => {
			await getOrCreateAccount(GUILD, ALICE);
			await grantFirstStep(GUILD, ALICE, "daily", { mesos: 100 });
		},
	],
	[
		"hourly income",
		["hourly-income"],
		async () => {
			await getOrCreateAccount(GUILD, ALICE);
			await payHourlyIncome(GUILD, ALICE, undefined, 5, 40);
		},
	],
	[
		"a treasure drop",
		["treasure"],
		() => Promise.resolve(treasure.run(createMockMessage({ content: "hi", overrides: { guild } }), client)),
	],
	[
		"a heist that succeeds, with gear",
		["heist-stake", "heist-gear", "heist-gear-back", "heist-stake-back", "heist-won"],
		async () => {
			await heist();
			await buyGear(GUILD, BOB);
			await playHeist(client, GUILD, () => 0);
		},
	],
	[
		"a heist that fails",
		["heist-stake"],
		async () => {
			await heist();
			await playHeist(client, GUILD, () => 0.999);
		},
	],
	[
		"a heist called off",
		["heist-stake", "heist-gear", "heist-gear-back", "heist-stake-back"],
		async () => {
			await heist();
			await buyGear(GUILD, BOB);
			await refundHeist(GUILD);
		},
	],
	[
		"a bounty with a won raid",
		["bounty-posted", "raid-stake", "raid-stake-back", "raid-loot-lost", "raid-won"],
		() => raid(0),
	],
	["a bounty with a lost raid", ["bounty-posted", "raid-stake", "raid-defended", "bounty-back"], () => raid(0.999)],
	[
		"the lottery",
		["lottery-ticket", "lottery-prize"],
		async () => {
			await lottery();
			await buyTickets(GUILD, { id: ALICE, username: "alice" }, 2);
			await Lottery.updateOne({ guildId: GUILD }, { $set: { nextDrawTime: new Date(0) } }).exec();
			await runLotteryDraws(client);
		},
	],
	[
		"a lottery split between winners",
		["lottery-ticket", "lottery-prize"],
		async () => {
			await lottery({ entryFee: 101, maxWinners: 2 });
			await fund(BOB, 1000);
			await buyTickets(GUILD, { id: ALICE, username: "alice" }, 2);
			await buyTickets(GUILD, { id: BOB, username: "bob" }, 1);
			await Lottery.updateOne({ guildId: GUILD }, { $set: { nextDrawTime: new Date(0) } }).exec();
			await runLotteryDraws(client);
		},
	],
	[
		"a lottery that is deleted",
		["lottery-ticket"],
		async () => {
			await lottery();
			await buyTickets(GUILD, { id: ALICE, username: "alice" }, 2);
			await deleteLottery(GUILD);
		},
	],
	[
		"a lottery that shuts before the entry lands",
		["lottery-ticket", "lottery-ticket-back"],
		async () => {
			await lottery();
			const entry = jest.spyOn(Lottery, "findOneAndUpdate").mockReturnValue(answering(null) as never);
			await buyTickets(GUILD, { id: ALICE, username: "alice" }, 2).catch(() => undefined);
			entry.mockRestore();
		},
	],
	[
		"what the removed casino still held",
		["casino-refund"],
		async () => {
			await mongoose.connection.collection("casinohands").insertOne({ guildId: GUILD, userId: ALICE, staked: 70 });
			await refundRetiredCasino();
		},
	],
	[
		"buying an item",
		["item"],
		async () => {
			await fund(ALICE, 500);
			await addInventoryItem(GUILD, ALICE, { itemId: "padlock", name: "Padlock", emoji: "🔒", quantity: 1 }, 5, 300);
			await addInventoryItem(GUILD, ALICE, { itemId: "padlock", name: "Padlock", emoji: "🔒", quantity: 1 }, 5, 100);
		},
	],
	[
		"a pet: bought, fed and rehomed",
		["pet-bought", "pet-food", "pet-rehomed"],
		async () => {
			await fund(ALICE, 100_000);
			await dog();
			await feedPet(GUILD, ALICE);
			await pet.subcommands
				?.find((part) => part.name === "rehome")
				?.run(createMockSubcommandInteraction("rehome", { overrides: as(ALICE) }), client);
		},
	],
	[
		"feeding a pet that has just gone",
		["pet-food", "pet-food-back"],
		async () => {
			await fund(ALICE, 100_000);
			await dog();
			const gone = jest.spyOn(Economy, "updateOne").mockReturnValueOnce(answering({ matchedCount: 0 }) as never);
			await feedPet(GUILD, ALICE).catch(() => undefined);
			gone.mockRestore();
		},
	],
	[
		"a title",
		["cosmetic"],
		async () => {
			await fund(ALICE, 500);
			await buyCosmetic(GUILD, ALICE, { id: "a-title", slot: "title" }, 400);
		},
	],
	[
		"a boat ticket",
		["boat-ticket"],
		async () => {
			await fund(ALICE, 2_000);
			const now = new Date();
			await buyBoatTicket(GUILD, ALICE, "sea", 1_500, { now, until: new Date(now.getTime() + 1_000) });
		},
	],
	[
		"improving a business",
		["facility"],
		async () => {
			await fund(ALICE, 80_000);
			const cafe = { businessId: "coffee_shop", name: "Coffee Shop", emoji: "☕", level: 1, income: 5 };
			await addBusiness(GUILD, ALICE, { ...cafe, purchasedAt: new Date(), lastCollected: null }, 50_000);
			await improveBusiness(GUILD, ALICE, cafe.businessId, 0, 15_000);
		},
	],
	[
		"a role from the shop, and one Discord refuses",
		["shop-role", "shop-role-back"],
		async () => {
			await fund(ALICE, 5000);
			await saveShopRole(GUILD, VIP, 500, null);
			await buyShopRole(...roleShop(false), VIP);
			await buyShopRole(...roleShop(true), VIP).catch(() => undefined);
		},
	],
	["a robbery", ["robbery-lost", "robbery-gained"], () => robbing("clean", 100)],
	["a fine that goes to nobody", ["robbery-fine"], () => robbing("caught", 100)],
	["compensation to the target", ["compensation-paid", "compensation-received"], () => robbing("fought", 100)],
	[
		"/transfer",
		["transfer-sent", "transfer-received"],
		async () => {
			await fund(ALICE, 500);
			const options = { user: bob, amount: "200" };
			await transferCommand.run?.(createMockInteraction({ options, overrides: as(ALICE) }), client);
			expect(await walletOf(BOB)).toBeGreaterThanOrEqual(200);
		},
	],
	[
		"a house",
		["house-bought", "house-sold"],
		async () => {
			await fund(ALICE, 1000);
			const house = { houseId: "hut", name: "Hut", emoji: "🏠", value: 900, purchasedAt: new Date() };
			await fillSlot(GUILD, ALICE, "house", house, 900);
			await sellHouse(GUILD, ALICE, house, 450);
		},
	],
	[
		"a business",
		["business-bought", "business-sold"],
		async () => {
			await fund(ALICE, 1000);
			const shop = { businessId: "cafe", name: "Cafe", emoji: "☕", level: 1, income: 5 };
			await addBusiness(GUILD, ALICE, { ...shop, purchasedAt: new Date(), lastCollected: null }, 800);
			await removeBusiness(GUILD, ALICE, { ...shop, value: 800 }, 400);
		},
	],
	[
		"mesos won in a giveaway",
		["giveaway-prize"],
		async () => {
			await handPrize(GUILD, ALICE, "a".repeat(24), { kind: "mesos", id: "mesos", amount: 500 });
			await handPrize(GUILD, ALICE, "a".repeat(24), { kind: "mesos", id: "mesos", amount: 500 });
			expect(await walletOf(ALICE)).toBe(ECONOMY.startingWallet + 500);
		},
	],
	[
		"staff changing a balance",
		["staff-added", "staff-removed"],
		async () => {
			await changeMoney(GUILD, ALICE, "wallet", 100);
			await changeMoney(GUILD, ALICE, "bank", 50);
			await changeMoney(GUILD, ALICE, "bank", -20);
		},
	],
	[
		"a prestige",
		["prestige"],
		async () => {
			await fund(ALICE, 1_000_000);
			await adjustBank(GUILD, ALICE, 5_000_000, "staff-added");
			await takePrestige(GUILD, ALICE, 0);
		},
	],
	[
		"an account that is closed",
		["account-closed"],
		async () => {
			await fund(ALICE, 1700);
			await fillSlot(
				GUILD,
				ALICE,
				"house",
				{ houseId: "hut", name: "Hut", emoji: "🏠", value: 1000, purchasedAt: new Date() },
				1000,
			);
			await deleteAccount(GUILD, ALICE);
			expect((await booksOf(GUILD)).property["account-closed"]?.amount).toBe(-1000);
		},
	],
];

/** What the paths above book as held without a balance moving, beside the other side of every source they name. */
const HELD_ONLY: Partial<Record<string, HeldSource[]>> = {
	"a catch Mango takes at the plantation": ["stash-catch"],
	"a heist that succeeds, with gear": ["gear-used"],
	"a heist that fails": ["heist-lost"],
	"a bounty with a won raid": ["pot-left"],
	"a bounty with a lost raid": ["bounty-fee"],
	"the lottery": ["lottery-base"],
	"a lottery split between winners": ["lottery-left"],
	"a lottery that is deleted": ["held-closed"],
};

const answering = (value: unknown): object => {
	const query: Record<string, unknown> = { exec: () => Promise.resolve(value) };
	query["lean"] = () => query;
	return query;
};

async function heist(): Promise<void> {
	await fund(ALICE, 5000);
	await fund(BOB, 5000);
	await beginHeist({ guildId: GUILD, channelId: CHANNEL, leaderId: ALICE, stake: 1000 });
	expect(await joinHeist(GUILD, BOB)).toMatchObject({ kind: "joined" });
}

async function raid(roll: number): Promise<void> {
	await fund(ALICE, 10_000);
	await fund(BOB, 10_000);
	await fund(CAROL, 1);
	await adjustBank(GUILD, CAROL, 200_000, "staff-added");
	const poster = "100000000000000004";
	await fund(poster, 20_001);
	await placeBounty({ guildId: GUILD, posterId: poster, targetId: CAROL, amount: 20_001 });
	await beginRaid({ guildId: GUILD, channelId: CHANNEL, leaderId: ALICE, targetId: CAROL });
	expect(await joinRaidAs(GUILD, CAROL, BOB)).toMatchObject({ kind: "joined" });
	await playRaid(client, GUILD, CAROL, () => roll);
}

async function lottery(settings: { entryFee?: number; maxWinners?: number } = {}): Promise<void> {
	await fund(ALICE, 1000);
	await saveLottery(GUILD, {
		isActive: true,
		isFrozen: false,
		entryFee: 100,
		basePrizePool: 50,
		maxWinners: 1,
		frequency: "daily",
		nextDrawTime: new Date(Date.now() + 60_000),
		announcementChannelId: CHANNEL,
		...settings,
		lastModifiedBy: "1",
	});
}

async function dog(): Promise<void> {
	const now = new Date();
	const pets = { petId: "dog", name: "Dog", type: "Dog", emoji: "🐶", happiness: 100, hunger: 100 };
	await fillSlot(GUILD, ALICE, "pet", { ...pets, purchasedAt: now, lastFed: now, lastWalked: now }, 5000);
}

async function robbing(scene: string, amount: number): Promise<void> {
	await fund(ALICE, 1000);
	await fund(BOB, 10_000);
	await robbery(scene, amount);
}

describeWithMongo("every way money moves", () => {
	beforeEach(() => mongoose.connection.collection("casinohands").deleteMany({}));

	it.each(PATHS)(
		"%s is booked, and the books match liquid, held and property each by itself",
		async (name, sources, run) => {
			await run();

			const before = await booksOf(GUILD);
			expect(Object.keys(before.money)).toEqual(expect.arrayContaining(sources));
			expect(Object.keys(before.held)).toEqual(expect.arrayContaining(HELD_ONLY[name] ?? []));
			expect(await gapsIn(GUILD)).toEqual(NO_GAPS);

			expect((await writeWaitingTotals()).failed).toEqual([]);
			expect(await leftovers()).toBe(0);
			expect(await booksOf(GUILD)).toEqual(before);
			expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
			expect((await readWealth(GUILD, "2000-01-01")).base).toEqual(NO_GAPS);

			const kept = JSON.stringify([await MoneyDay.find().lean().exec(), await ActivityDay.find().lean().exec()]);
			for (const id of [ALICE, BOB, CAROL]) expect(kept).not.toContain(id);
		},
	);
});

describe("the list of money sources", () => {
	it("has a tested path for every source but the two only a race can reach", () => {
		const tested = new Set(PATHS.flatMap(([, sources]) => sources));
		const untested = (Object.keys(MONEY_SOURCES) as MoneySource[]).filter((source) => !tested.has(source));
		// `moneyRepository.test.ts` and `heldMoney.test.ts` race for these.
		expect(untested).toEqual(["payment-returned", "raid-loot-back"]);
	});

	it("has a tested path for everything that changes held money by itself, and names no source twice", () => {
		const tested = new Set(Object.values(HELD_ONLY).flat());
		expect(Object.keys(HELD_ONLY_SOURCES).filter((source) => !tested.has(source as HeldSource))).toEqual([]);
		expect(Object.keys(HELD_ONLY).filter((name) => !PATHS.some(([path]) => path === name))).toEqual([]);
		expect(PAIRED_SOURCES.filter((source) => source in HELD_ONLY_SOURCES)).toEqual([]);
	});

	it("counts only deeds the bot has, besides a contract, which is nobody's deed", () => {
		const { contract, ...recorded } = ACTIVITY_OF_DEED;
		const deeds: readonly Deed[] = Object.keys(recorded) as (keyof typeof recorded)[];
		expect(deeds).toEqual(["work", "fish", "hunt", "scout", "quest"]);
		expect(contract).toBe("contracts");
	});
});

const SRC = join(__dirname, "../../../src");

function modules(dir: string): string[] {
	return readdirSync(dir).flatMap((entry) => {
		const path = join(dir, entry);
		if (statSync(path).isDirectory()) return modules(path);
		return path.endsWith(".ts") ? [relative(SRC, path).split(sep).join("/")] : [];
	});
}

/** The compiler asks every payment for its source; this is what stops a balance being changed without the payment. */
describe("who can change a balance", () => {
	const files = modules(SRC).map((file) => ({ file, text: readFileSync(join(SRC, file), "utf8") }));

	it("is only the economy's own repositories, since nothing else reaches the model", () => {
		const reaching = files.filter(({ text }) =>
			/import\s*\{[^}]*(?<!type )\bEconomy\b[^}]*\}\s*from\s*"@database(?:\/models\/economy\.schema)?"|model(?:<[^>]*>)?\(\s*"Economy"|collection\(\s*"economies"/.test(
				text,
			),
		);
		expect(reaching.map(({ file }) => file).sort()).toEqual([
			"database/models/economy.schema.ts",
			"database/repositories/accountRepository.ts",
			"database/repositories/economyDayRepository.ts",
			"database/repositories/economyLockRepository.ts",
			"database/repositories/economyRepository.ts",
			"database/repositories/economyResetRepository.ts",
			"database/repositories/economySnapshotRepository.ts",
			"database/repositories/moneyRepository.ts",
		]);
	});

	it("goes for what the bot holds too, so nothing takes from a pot without booking it", () => {
		const reaching = files.filter(({ text }) =>
			/import\s*\{[^}]*(?<!type )\b(?:Heist|Bounty|Lottery|MangoStashEntry)\b[^}]*\}\s*from\s*"@database/.test(text),
		);
		expect(reaching.map(({ file }) => file).sort()).toEqual([
			"database/repositories/accountRepository.ts",
			"database/repositories/bountyRepository.ts",
			"database/repositories/economyDayRepository.ts",
			"database/repositories/economyResetRepository.ts",
			"database/repositories/economySnapshotRepository.ts",
			"database/repositories/heistRepository.ts",
			"database/repositories/lotteryRepository.ts",
			"database/repositories/mangoStashRepository.ts",
		]);
	});

	it("puts nothing into a game with a plain debit, which a stop before the second write would lose", () => {
		const held = Object.entries(MONEY_SOURCES).flatMap(([source, { kind, flow }]) =>
			kind === "held" && flow === "out" ? [source] : [],
		);
		const debit = new RegExp(`\\bdebit(?:Wallet|Bank)\\([^;]*"(?:${held.join("|")})"`);
		expect(debit.test('await debitWallet(guildId, userId, stake, "heist-stake")')).toBe(true);
		expect(files.filter(({ text }) => debit.test(text)).map(({ file }) => file)).toEqual([]);
	});

	it("never writes a balance by hand there, except where the same update books it or nothing enters or leaves", () => {
		const byHand = files
			.filter(({ file }) => file.startsWith("database/repositories/"))
			.flatMap(({ file, text }) =>
				text
					.split(/(?=^(?:export )?(?:async )?function |^const \w+ = \()/m)
					.filter((part) =>
						/\$inc: \{[^}]*\b(?:wallet|bank)\b|^\s+(?:wallet|bank): (?!true|number|account)/m.test(part),
					)
					.filter((part) => !/bookedStage\(|booked\(/.test(part))
					.map((part) => `${file.split("/").at(-1) ?? ""}: ${/(?:function|const) (\w+)/.exec(part)?.[1] ?? "?"}`),
			);
		expect(byHand).toEqual([
			"economyRepository.ts: deposit",
			"economyRepository.ts: withdraw",
			"economyRepository.ts: getGuildTotals",
		]);
	});
});
