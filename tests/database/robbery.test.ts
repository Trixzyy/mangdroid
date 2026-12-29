import { setAccount } from "../helpers/economyAccount";
import { gapsIn, NO_GAPS } from "../helpers/moneyRecord";
import { describeWithMongo } from "../helpers/mongo";
import { HOUR_MS } from "@config/constants";
import {
	adjustBank,
	adjustWallet,
	breakPadlock,
	claimCooldown,
	findAccount,
	getOrCreateAccount,
	releaseCooldown,
	sendMoney,
	takeFine,
} from "@database/repositories/economyRepository";

jest.mock("@database/repositories/tuningRepository", () => ({
	getTuning: jest.fn(() => Promise.resolve({ startingWallet: 0 })),
}));

const GUILD = "111111111111111111";
const TARGET = "222222222222222222";
const ROBBER = "333333333333333333";
const NOW = new Date();
const later = (ms: number): Date => new Date(NOW.getTime() + ms);

const rob = (fromRobber = ROBBER, now = NOW): ReturnType<typeof sendMoney> =>
	sendMoney({
		guildId: GUILD,
		fromId: TARGET,
		toId: fromRobber,
		amount: 100,
		out: "robbery-lost",
		into: "robbery-gained",
		protect: { now, until: new Date(now.getTime() + HOUR_MS) },
	});

const purses = async (userId: string): Promise<[number, number]> => {
	const account = await findAccount(GUILD, userId);
	return [account?.wallet ?? 0, account?.bank ?? 0];
};

describeWithMongo("being robbed", () => {
	it("lets one of twenty robbers at the same moment through, and protects the target for the hour", async () => {
		await adjustWallet(GUILD, TARGET, 10_000, "staff-added");
		const robbers = Array.from({ length: 20 }, (_, index) => `4000000000000000${String(index).padStart(2, "0")}`);

		const taken = await Promise.all(robbers.map((id) => rob(id)));

		expect(taken.filter((sent) => sent !== null)).toHaveLength(1);
		expect(await purses(TARGET)).toEqual([9_900, 0]);
		expect(await rob(ROBBER, later(HOUR_MS - 1))).toBeNull();
		expect(await rob(ROBBER, later(HOUR_MS))).not.toBeNull();
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("protects nobody when nothing could be taken", async () => {
		await adjustWallet(GUILD, TARGET, 50, "staff-added");
		expect(await rob()).toBeNull();
		expect((await findAccount(GUILD, TARGET))?.robberyProtectedUntil).toBeUndefined();
	});

	it("leaves a transfer alone, whoever is protected", async () => {
		await adjustWallet(GUILD, TARGET, 1_000, "staff-added");
		await rob();
		const sent = await sendMoney({
			guildId: GUILD,
			fromId: TARGET,
			toId: ROBBER,
			amount: 10,
			out: "transfer-sent",
			into: "transfer-received",
		});
		expect(sent).not.toBeNull();
	});

	it("breaks a padlock only for somebody who could have been robbed", async () => {
		await getOrCreateAccount(GUILD, TARGET);
		await setAccount(GUILD, TARGET, {
			inventory: [{ itemId: "padlock", name: "Padlock", emoji: "🔒", quantity: 1, purchasedAt: NOW }],
			robberyProtectedUntil: later(HOUR_MS),
		});
		expect(await breakPadlock(GUILD, TARGET, NOW)).toBe(false);
		expect(await breakPadlock(GUILD, TARGET, later(HOUR_MS))).toBe(true);
		expect(await breakPadlock(GUILD, TARGET, later(HOUR_MS))).toBe(false);
	});

	it("hands a wait back once, and never one claimed since", async () => {
		await getOrCreateAccount(GUILD, ROBBER);
		expect(await claimCooldown(GUILD, ROBBER, "rob", null, NOW)).toBe(true);
		await releaseCooldown(GUILD, ROBBER, "rob", NOW, null);
		expect((await findAccount(GUILD, ROBBER))?.lastRobbed).toBeNull();

		expect(await claimCooldown(GUILD, ROBBER, "rob", null, later(5))).toBe(true);
		await releaseCooldown(GUILD, ROBBER, "rob", NOW, null);
		expect((await findAccount(GUILD, ROBBER))?.lastRobbed).toEqual(later(5));
	});
});

describeWithMongo("a robbery's fine", () => {
	it.each([
		["from the wallet when it is enough", 400, 400, 250, [150, 400], 0],
		["from the bank for what the wallet lacks", 100, 400, 250, [0, 250], 150],
		["as all there is when that is less", 60, 40, 100, [0, 0], 40],
		["as nothing from somebody with nothing", 0, 0, 0, [0, 0], 0],
	])("is taken %s", async (_name, wallet, bank, paid, left, fromBank) => {
		await getOrCreateAccount(GUILD, ROBBER);
		if (wallet > 0) await adjustWallet(GUILD, ROBBER, wallet, "staff-added");
		if (bank > 0) await adjustBank(GUILD, ROBBER, bank, "staff-added");

		expect(await takeFine(GUILD, ROBBER, 250, null)).toMatchObject({ paid, fromBank });
		expect(await purses(ROBBER)).toEqual(left);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("reaches the person they tried to rob, and stays in the books", async () => {
		await adjustWallet(GUILD, ROBBER, 100, "staff-added");
		await adjustBank(GUILD, ROBBER, 100, "staff-added");
		expect((await takeFine(GUILD, ROBBER, 250, TARGET))?.paid).toBe(200);
		expect(await purses(TARGET)).toEqual([200, 0]);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});

	it("never goes below zero, however many come at once", async () => {
		await adjustWallet(GUILD, ROBBER, 300, "staff-added");
		await adjustBank(GUILD, ROBBER, 300, "staff-added");
		const fines = await Promise.all(Array.from({ length: 10 }, () => takeFine(GUILD, ROBBER, 250, null)));
		const [wallet, bank] = await purses(ROBBER);
		expect(Math.min(wallet, bank)).toBeGreaterThanOrEqual(0);
		expect(fines.reduce((sum, fine) => sum + (fine?.paid ?? 0), 0)).toBe(600 - wallet - bank);
		expect(await gapsIn(GUILD)).toEqual(NO_GAPS);
	});
});
