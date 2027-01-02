import { describeWithMongo } from "../helpers/mongo";
import { ECONOMY } from "@config/constants";
import { Economy } from "@database/models/economy.schema";
import {
	ECONOMY_VERSION,
	incomeEarners,
	markEconomyActive,
	addBusiness,
	adjustBank,
	adjustWallet,
	claimCooldown,
	debitWallet,
	deposit,
	giveUpPet,
	sellHouse,
	fillSlot,
	findAccount,
	findDressed,
	countGlobalAccounts,
	getEconomyRank,
	getEconomyStanding,
	getGlobalLeaderboard,
	getGlobalRank,
	getGlobalStanding,
	getLeaderboard,
	getOrCreateAccount,
	lookAtAccount,
	resetGuild,
	transfer,
	updatePet,
	withdraw,
} from "@database/repositories/economyRepository";

const GUILD = "111111111111111111";
const ALICE = "222222222222222222";
const BOB = "333333333333333333";

/** `t?lottery enter -1000` once reached a debit of minus a thousand fees, which the `$inc` paid out as a credit. */
describe("a negative debit", () => {
	it("is refused before the database is asked, on every way money leaves a balance", async () => {
		await expect(debitWallet(GUILD, ALICE, -5, "item")).rejects.toThrow(/never negative/);
		await expect(deposit(GUILD, ALICE, -5)).rejects.toThrow(/never negative/);
		await expect(withdraw(GUILD, ALICE, -5)).rejects.toThrow(/never negative/);
		await expect(debitWallet(GUILD, ALICE, Number.NaN, "item")).rejects.toThrow(/never negative/);
	});
});

describeWithMongo("economyRepository", () => {
	it("finds who wears something in one server, and leaves out everybody else", async () => {
		await Economy.create([
			{ guildId: GUILD, userId: ALICE, title: "team_player" },
			{ guildId: GUILD, userId: BOB },
			{ guildId: "111111111111111112", userId: BOB, style: "leaf" },
		]);
		const found = await findDressed(GUILD, [ALICE, BOB]);
		expect(found.map((account) => account.userId)).toEqual([ALICE]);
	});

	it("creates an account on first use and reuses it after", async () => {
		const first = await getOrCreateAccount(GUILD, ALICE);
		const second = await getOrCreateAccount(GUILD, ALICE);

		expect(second.wallet).toBe(first.wallet);
		expect(await findAccount(GUILD, ALICE)).not.toBeNull();
	});

	it("keeps accounts separate per server", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		expect(await findAccount("444444444444444444", ALICE)).toBeNull();
	});

	it("does not lose concurrent balance changes", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await Promise.all(Array.from({ length: 20 }, () => adjustWallet(GUILD, ALICE, 10, "daily")));

		const account = await findAccount(GUILD, ALICE);
		expect(account?.wallet).toBe(500 + 200);
	});

	it("refuses to overdraw a wallet", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		expect(await debitWallet(GUILD, ALICE, 10_000, "item")).toBeNull();
		expect((await findAccount(GUILD, ALICE))?.wallet).toBe(500);
	});

	it("moves money between wallet and bank without creating any", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await deposit(GUILD, ALICE, 200);
		await withdraw(GUILD, ALICE, 50);

		const account = await findAccount(GUILD, ALICE);
		expect(account?.wallet).toBe(350);
		expect(account?.bank).toBe(150);
	});

	it("transfers all-or-nothing", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await getOrCreateAccount(GUILD, BOB);

		expect(await transfer(GUILD, ALICE, BOB, 100)).toBe(true);
		expect(await transfer(GUILD, ALICE, BOB, 10_000)).toBe(false);

		expect((await findAccount(GUILD, ALICE))?.wallet).toBe(400);
		expect((await findAccount(GUILD, BOB))?.wallet).toBe(600);
	});

	/** Two at once would both fit if the day's total were read first and written after. */
	it("holds a new account to its limit for the day, however many transfers arrive together", async () => {
		await adjustWallet(GUILD, ALICE, 10_000, "daily");
		const today = { day: "2026-12-24", limit: 1_000 };

		const sent = await Promise.all([1, 2, 3].map(async () => transfer(GUILD, ALICE, BOB, 400, today)));
		expect(sent.filter(Boolean)).toHaveLength(2);
		expect((await findAccount(GUILD, ALICE))?.sent).toEqual({ day: "2026-12-24", total: 800 });

		expect(await transfer(GUILD, ALICE, BOB, 1_001, { ...today, day: "2026-12-25" })).toBe(false);
		expect(await transfer(GUILD, ALICE, BOB, 1_000, { ...today, day: "2026-12-25" })).toBe(true);
		expect((await findAccount(GUILD, ALICE))?.sent).toEqual({ day: "2026-12-25", total: 1_000 });
	});

	it("ranks the leaderboard by the requested field", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await getOrCreateAccount(GUILD, BOB);
		await adjustWallet(GUILD, BOB, 1_000, "daily");

		const [top] = await getLeaderboard(GUILD, 10, "wallet");
		expect(top?.userId).toBe(BOB);
	});

	it("wipes a server without touching another", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await getOrCreateAccount("444444444444444444", ALICE);

		expect(await resetGuild(GUILD)).toBe(1);
		expect(await findAccount("444444444444444444", ALICE)).not.toBeNull();
	});

	/** Two `/beg` runs at once both read an expired cooldown, and both were paid. */
	it("lets only one of two runs racing claim a cooldown", async () => {
		const account = await getOrCreateAccount(GUILD, ALICE);
		const at = new Date();
		const earned = { pay: { beg: 30 }, counts: { begged: 1, "careers.chef": 1 } };

		const claims = await Promise.all([
			claimCooldown(GUILD, ALICE, "beg", account.lastBegged, at, earned),
			claimCooldown(GUILD, ALICE, "beg", account.lastBegged, at, earned),
		]);

		expect(claims.filter(Boolean)).toHaveLength(1);
		expect(await findAccount(GUILD, ALICE)).toMatchObject({
			lastBegged: at,
			wallet: 530,
			begged: 1,
			careers: { chef: 1 },
		});
		expect(await claimCooldown(GUILD, ALICE, "rob", null, at)).toBe(true);
	});

	/** Pressing Sell twice refunded the house twice, and buying two houses at once kept one and charged for both. */
	it("fills a slot only while it is empty and empties it only while it holds what was read", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		const house = { houseId: "cabin", name: "Cabin", emoji: "🏠", value: 100, purchasedAt: new Date() };

		const fills = await Promise.all([
			fillSlot(GUILD, ALICE, "house", house),
			fillSlot(GUILD, ALICE, "house", { ...house, houseId: "manor" }),
		]);
		expect(fills.filter(Boolean)).toHaveLength(1);

		const owned = (await findAccount(GUILD, ALICE))?.house ?? house;
		const empties = await Promise.all([sellHouse(GUILD, ALICE, owned), sellHouse(GUILD, ALICE, owned)]);
		expect(empties.filter(Boolean)).toHaveLength(1);
		expect((await findAccount(GUILD, ALICE))?.house).toBeNull();
	});

	/** Feeding a pet while rehoming it wrote the whole pet back after the refund, so both were kept. */
	it("changes a pet only while it is still the same pet", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		const pet = {
			petId: "cat",
			name: "Cat",
			type: "Cat",
			emoji: "🐱",
			happiness: 50,
			hunger: 50,
			purchasedAt: new Date(),
			lastFed: null,
			lastWalked: null,
		};
		await fillSlot(GUILD, ALICE, "pet", pet);

		expect(await updatePet(GUILD, ALICE, "cat", { hunger: 100 })).toBe(true);
		expect((await findAccount(GUILD, ALICE))?.pet).toMatchObject({ hunger: 100, happiness: 50 });

		await giveUpPet(GUILD, ALICE, "cat");
		expect(await updatePet(GUILD, ALICE, "cat", { hunger: 100 })).toBe(false);
		expect((await findAccount(GUILD, ALICE))?.pet).toBeNull();
	});

	/** Two businesses bought at once each wrote the list as it was read, so one of them vanished after being paid for. */
	it("adds each business once and keeps every one bought at the same time", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		const business = (businessId: string) => ({
			businessId,
			name: businessId,
			emoji: "🏢",
			level: 1,
			income: 10,
			purchasedAt: new Date(),
			lastCollected: null,
		});

		const added = await Promise.all([
			addBusiness(GUILD, ALICE, business("bakery")),
			addBusiness(GUILD, ALICE, business("garage")),
			addBusiness(GUILD, ALICE, business("bakery")),
		]);

		expect(added.filter(Boolean)).toHaveLength(2);
		expect((await findAccount(GUILD, ALICE))?.businesses.map((owned) => owned.businessId).sort()).toEqual([
			"bakery",
			"garage",
		]);
	});

	describe("the bot-wide board", () => {
		const OTHER = "555555555555555555";
		const LEFT = "666666666666666666";
		const CAROL = "777777777777777777";

		beforeEach(async () => {
			// Alice is middling in each server but first once they are added up; Bob is richest in one.
			await adjustWallet(GUILD, ALICE, 400, "daily");
			await adjustWallet(OTHER, ALICE, 400, "daily");
			await adjustWallet(GUILD, BOB, 1_000, "daily");
			await adjustBank(GUILD, BOB, 0, "daily");
			await adjustWallet(LEFT, CAROL, 100_000, "daily");
		});

		it("adds each person's servers together and ranks the people", async () => {
			const board = await getGlobalLeaderboard([GUILD, OTHER], 10, "total");

			expect(board.map((row) => row.userId)).toEqual([ALICE, BOB]);
			expect(board[0]).toMatchObject({ wallet: 800 + ECONOMY.startingWallet * 2, bank: 0 });
		});

		/** A server the bot has left is no longer part of the bot, so its money must not be either. */
		it("leaves out servers it is not asked about", async () => {
			const board = await getGlobalLeaderboard([GUILD, OTHER], 10, "total");

			expect(board.map((row) => row.userId)).not.toContain(CAROL);
			expect(await countGlobalAccounts([GUILD, OTHER])).toBe(2);
		});

		it("ranks by the purse asked for", async () => {
			await adjustBank(OTHER, ALICE, 5_000, "daily");

			expect((await getGlobalLeaderboard([GUILD, OTHER], 10, "bank"))[0]?.userId).toBe(ALICE);
			expect(await getGlobalRank([GUILD, OTHER], ALICE, "bank")).toBe(1);
			expect(await getGlobalRank([GUILD, OTHER], BOB, "bank")).toBe(2);
		});

		it("has no rank for somebody with no account in those servers", async () => {
			expect(await getGlobalRank([GUILD, OTHER], CAROL, "total")).toBeNull();
			expect(await getGlobalStanding([GUILD, OTHER], CAROL, "total")).toBeNull();
		});

		/** The reader's own row under the top ten shows these figures, so they must be the added-up ones. */
		it("gives somebody's added-up balances beside their rank", async () => {
			expect(await getGlobalStanding([GUILD, OTHER], ALICE, "total")).toEqual({
				userId: ALICE,
				wallet: 800 + ECONOMY.startingWallet * 2,
				bank: 0,
				total: 800 + ECONOMY.startingWallet * 2,
				rank: 1,
			});
		});

		it("gives somebody's balances in one server beside their rank there", async () => {
			const standing = await getEconomyStanding(GUILD, ALICE, "wallet");

			expect(standing).toMatchObject({ wallet: 400 + ECONOMY.startingWallet, rank: 2 });
			expect(await getEconomyStanding(GUILD, CAROL, "wallet")).toBeNull();
		});

		it("ranks within one server by wallet too", async () => {
			expect(await getEconomyRank(GUILD, BOB, "wallet")).toBe(1);
			expect(await getEconomyRank(GUILD, ALICE, "wallet")).toBe(2);
		});
	});
});

describeWithMongo("the rebalance's conversion", () => {
	/** An account from before the rebalance kept a Bank Upgrade the shop no longer sells, and a job level it never earned. */
	it("refunds each Bank Upgrade into the bank and catches the job level up with shifts worked, once", async () => {
		await Economy.collection.insertOne({
			guildId: GUILD,
			userId: ALICE,
			wallet: 0,
			bank: 500,
			worked: 37,
			inventory: [
				{ itemId: "bank_upgrade", name: "Bank Upgrade", quantity: 2 },
				{ itemId: "fishing_rod", name: "Fishing Rod", quantity: 1 },
			],
		});

		const first = await findAccount(GUILD, ALICE);
		const second = await findAccount(GUILD, ALICE);

		expect(first).toMatchObject({
			bank: 500 + 2 * ECONOMY.bankUpgradeRefund,
			jobLevel: 3,
			upgradeRefund: 2 * ECONOMY.bankUpgradeRefund,
			economyVersion: ECONOMY_VERSION,
		});
		expect(first?.inventory.map((item) => item.itemId)).toEqual(["fishing_rod"]);
		expect(second?.bank).toBe(first?.bank);
	});

	it("starts a new account already converted", async () => {
		const account = await getOrCreateAccount(GUILD, BOB);

		expect(account.economyVersion).toBe(ECONOMY_VERSION);
		expect(account.convertedAt).toBeInstanceOf(Date);
	});

	/** Balance, the shop and the inventory refused somebody with no account; the quests screen opened one just for looking. */
	it("shows zero to somebody with no account, and opens none for having looked", async () => {
		const look = await lookAtAccount(GUILD, BOB);

		expect(look).toMatchObject({ opened: false, wallet: 0, bank: 0, inventory: [], house: null, pet: null });
		expect(await findAccount(GUILD, BOB)).toBeNull();

		await getOrCreateAccount(GUILD, BOB);
		expect(await lookAtAccount(GUILD, BOB)).toMatchObject({ opened: true, wallet: ECONOMY.startingWallet });
	});

	/** The recipient's account was opened, starting wallet and all, before the sender turned out not to have the money. */
	it("opens no account for the target of a transfer that could not be paid", async () => {
		await getOrCreateAccount(GUILD, ALICE);

		expect(await transfer(GUILD, ALICE, BOB, 1_000_000)).toBe(false);
		expect(await findAccount(GUILD, BOB)).toBeNull();

		expect(await transfer(GUILD, ALICE, BOB, 100)).toBe(true);
		expect((await findAccount(GUILD, BOB))?.wallet).toBe(ECONOMY.startingWallet + 100);
	});

	/** Passive income only lands for a day after the owner last played, so the earners list must know who is active. */
	it("lists only owners who played within the window as passive earners", async () => {
		const now = Date.now();
		await getOrCreateAccount(GUILD, ALICE);
		await getOrCreateAccount(GUILD, BOB);
		await fillSlot(GUILD, ALICE, "house", {
			houseId: "small_apartment",
			name: "Flat",
			emoji: "🏠",
			value: 1,
			purchasedAt: new Date(),
		});
		await fillSlot(GUILD, BOB, "house", {
			houseId: "small_apartment",
			name: "Flat",
			emoji: "🏠",
			value: 1,
			purchasedAt: new Date(),
		});
		await markEconomyActive(GUILD, ALICE, now);

		const earners: string[] = [];
		for await (const earner of incomeEarners(1, new Date(now - 60_000))) earners.push(earner.userId);

		expect(earners).toEqual([ALICE]);
	});
});
