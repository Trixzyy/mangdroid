import { describeWithMongo } from "../helpers/mongo";
import { Economy } from "@database/models/economy.schema";
import {
	addBusiness,
	addInventoryItem,
	adjustWallet,
	closeAccount,
	deleteAccount,
	fillSlot,
	findAccount,
	getOrCreateAccount,
	lookAtAccount,
	removeBusiness,
	sellHouse,
	resetGuild,
} from "@database/repositories/economyRepository";

const GUILD = "111111111111111111";
const ALICE = "222222222222222222";
const HOUSE = { houseId: "hut", name: "Hut", emoji: "🛖", value: 300, purchasedAt: new Date() };
const SHOP = {
	businessId: "cafe",
	name: "Cafe",
	emoji: "☕",
	level: 1,
	income: 5,
	purchasedAt: new Date(),
	lastCollected: null,
};
const ROD = { itemId: "fishing-rod", name: "Fishing Rod", emoji: "🎣", quantity: 1 };

const wallet = async (): Promise<number | undefined> => (await findAccount(GUILD, ALICE))?.wallet;

async function closed(): Promise<void> {
	expect(await closeAccount(await getOrCreateAccount(GUILD, ALICE))).toBe(true);
}

describeWithMongo("an account closed and opened again", () => {
	it("is not paid the starting money a second time, however it is opened", async () => {
		expect((await getOrCreateAccount(GUILD, ALICE)).wallet).toBeGreaterThan(0);
		await closed();
		expect(await findAccount(GUILD, ALICE)).toBeNull();

		expect((await getOrCreateAccount(GUILD, ALICE)).wallet).toBe(0);
		await closed();
		expect((await adjustWallet(GUILD, ALICE, 5, "daily")).wallet).toBe(5);
	});

	it("remembers the achievements and quests already paid for", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		const quests = { day: "2026-12-17", progress: { work: 2 }, claimed: ["work"] };
		await Economy.updateOne(
			{ guildId: GUILD, userId: ALICE },
			{ $set: { achievements: [{ id: "first-shift", at: new Date(0) }], quests } },
		);
		await closed();

		const reopened = await getOrCreateAccount(GUILD, ALICE);
		expect(reopened.achievements?.map((earned) => earned.id)).toEqual(["first-shift"]);
		expect(reopened.quests).toMatchObject(quests);
	});

	it("shows what was already paid for while it is closed, without opening it again", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await Economy.updateOne(
			{ guildId: GUILD, userId: ALICE },
			{ $set: { achievements: [{ id: "first-shift", at: new Date(0) }] } },
		);
		await closed();

		const look = await lookAtAccount(GUILD, ALICE);
		expect(look).toMatchObject({ opened: false, wallet: 0, achievements: [{ id: "first-shift" }] });
		expect(await findAccount(GUILD, ALICE)).toBeNull();
	});

	it("stays open when it changed after it was read", async () => {
		const read = await getOrCreateAccount(GUILD, ALICE);
		await adjustWallet(GUILD, ALICE, 5, "daily");

		expect(await closeAccount(read)).toBe(false);
		expect(await findAccount(GUILD, ALICE)).not.toBeNull();
	});

	it("starts afresh after an administrator's wipe of the person or the server", async () => {
		const first = (await getOrCreateAccount(GUILD, ALICE)).wallet;
		await closed();
		await deleteAccount(GUILD, ALICE);
		expect((await getOrCreateAccount(GUILD, ALICE)).wallet).toBe(first);

		await closed();
		await resetGuild(GUILD);
		expect((await getOrCreateAccount(GUILD, ALICE)).wallet).toBe(first);
	});
});

describeWithMongo("buying and selling", () => {
	beforeEach(async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await Economy.updateOne({ guildId: GUILD, userId: ALICE }, { $set: { wallet: 300 } });
	});

	it("takes the price and hands over the goods together, or does neither", async () => {
		expect(await fillSlot(GUILD, ALICE, "house", HOUSE, 301)).toBe(false);
		expect(await addBusiness(GUILD, ALICE, SHOP, 301)).toBe(false);
		expect(await addInventoryItem(GUILD, ALICE, ROD, undefined, 301)).toBeNull();
		expect(await wallet()).toBe(300);

		expect(await fillSlot(GUILD, ALICE, "house", HOUSE, 100)).toBe(true);
		expect(await fillSlot(GUILD, ALICE, "house", HOUSE, 100)).toBe(false);
		expect(await addBusiness(GUILD, ALICE, SHOP, 100)).toBe(true);
		expect(await addBusiness(GUILD, ALICE, SHOP, 100)).toBe(false);
		expect(await wallet()).toBe(100);
	});

	it("never charges past the limit on an item, or past what is in the wallet", async () => {
		const bought = await Promise.all([1, 2, 3, 4, 5].map(() => addInventoryItem(GUILD, ALICE, ROD, undefined, 100)));
		expect(bought.filter((account) => account !== null)).toHaveLength(3);
		expect(await wallet()).toBe(0);
	});

	it("pays for a sale once, however many presses arrive", async () => {
		await fillSlot(GUILD, ALICE, "house", HOUSE);
		await addBusiness(GUILD, ALICE, SHOP);

		await Promise.all([1, 2, 3].map(() => sellHouse(GUILD, ALICE, HOUSE, 50)));
		await Promise.all([1, 2, 3].map(() => removeBusiness(GUILD, ALICE, { ...SHOP, value: 0 }, 7)));

		expect(await wallet()).toBe(357);
	});
});
