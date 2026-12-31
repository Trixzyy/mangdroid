import { setAccount } from "../../helpers/economyAccount";
import { MINUTE_MS } from "@config/constants";
import { UserFacingError } from "@core/errors";
import { Economy } from "@database/models/economy.schema";
import { Giveaway } from "@database/models/giveaway.schema";
import { eraseUserData } from "@database/repositories/accountRepository";
import { lockEconomy, unlockEconomy } from "@database/repositories/economyLockRepository";
import { findAccount, getOrCreateAccount } from "@database/repositories/economyRepository";
import { findGiveaway, type StoredGiveaway } from "@database/repositories/giveawayRepository";
import { giveByHand, handPrize } from "@lib/economy/giftActions.util";
import { changeGiveaway, endGiveaway, rerollGiveaway, startGiveaway } from "@lib/giveaways/giveawayActions.util";
import { enterGiveaway } from "@lib/giveaways/giveawayEntries.util";
import { collectPet, petChoice, wearPrize } from "@lib/giveaways/giveawayPrizes.util";
import { runDueGiveaways } from "@lib/giveaways/giveawayRun.util";
import { type Gift } from "@testify/shared";
import { CHANNEL, type FakeDiscord, fakeDiscord, GUILD, HOST, people, saidIn } from "@tests/helpers/giveaways";
import { describeWithMongo } from "@tests/helpers/mongo";

const ADMIN = { mayGive: true };
const TITLE: Gift = { kind: "title", id: "big_spender", amount: 1 };
const PHOENIX: Gift = { kind: "pet", id: "phoenix", amount: 1 };
const MESOS: Gift = { kind: "mesos", id: "mesos", amount: 5_000 };
const [ANN = "", BEN = "", CAT = ""] = people(3);

const boughtPet = (petId: string) => ({
	petId,
	name: "Rex",
	type: "Husky",
	emoji: "🐕",
	happiness: 100,
	hunger: 100,
	purchasedAt: new Date(),
	lastFed: null,
	lastWalked: null,
});

describeWithMongo("prizes from the economy", () => {
	let discord: FakeDiscord;

	beforeEach(() => {
		discord = fakeDiscord();
	});

	afterEach(() => {
		discord.client.timers.stopAll();
	});

	const start = (gift: Gift, winnerCount = 1): Promise<StoredGiveaway> =>
		startGiveaway(
			discord.client,
			discord.guild,
			{
				channelId: CHANNEL,
				prize: "Prize",
				description: "",
				winnerCount,
				durationMs: 60 * MINUTE_MS,
				startAt: null,
				hostedBy: HOST,
				gift,
			},
			ADMIN,
		);
	const enter = (id: string, userId: string) => enterGiveaway(discord.client, GUILD, id, userId);
	const end = (id: string) => endGiveaway(discord.client, GUILD, id);
	const stored = async (id: string): Promise<StoredGiveaway> => {
		const found = await findGiveaway(GUILD, id);
		if (found === null) throw new Error("The giveaway is gone.");
		return found;
	};
	const account = (userId: string) => findAccount(GUILD, userId);
	const letGo = (id: string) => Giveaway.updateOne({ _id: id }, { $set: { claimedUntil: null } }).exec();

	it("gives every winner a title once, however often it is tried, and lets only them put it on", async () => {
		const { id } = await start(TITLE, 2);
		await Promise.all([ANN, BEN].map((userId) => enter(id, userId)));
		await end(id);

		expect((await account(ANN))?.cosmetics).toEqual(["big_spender"]);
		expect((await account(BEN))?.cosmetics).toEqual(["big_spender"]);
		expect((await account(ANN))?.title ?? null).toBeNull();
		expect((await stored(id)).prizeDueIds).toEqual([]);
		expect(saidIn(discord.send.mock.lastCall)).toContain("Wear it");

		expect(await wearPrize(GUILD, id, ANN)).toBe("Big Spender");
		expect((await account(ANN))?.title).toBe("big_spender");
		await expect(wearPrize(GUILD, id, CAT)).rejects.toThrow(/Only the winners/);
	});

	it("pays mesos once when a stop comes between the payment and the note of it", async () => {
		const { id } = await start(MESOS);
		await enter(id, ANN);
		await end(id);
		const paid = (await account(ANN))?.wallet;

		await Giveaway.updateOne({ _id: id }, { $set: { prizeDueIds: [ANN], announcePending: true } }).exec();
		await letGo(id);
		await runDueGiveaways(discord.client);
		await Promise.all(Array.from({ length: 8 }, () => handPrize(GUILD, ANN, id, MESOS)));

		expect((await account(ANN))?.wallet).toBe(paid);
		expect((await stored(id)).prizeDueIds).toEqual([]);
	});

	it("pays once when several workers reach a winner at the same moment", async () => {
		await getOrCreateAccount(GUILD, ANN);
		const before = (await findAccount(GUILD, ANN))?.wallet ?? 0;
		await Promise.all(Array.from({ length: 8 }, () => handPrize(GUILD, ANN, "b".repeat(24), MESOS)));
		expect((await findAccount(GUILD, ANN))?.wallet).toBe(before + MESOS.amount);
	});

	it("names the winners while the economy is shut, and hands the prize over once it opens", async () => {
		const { id } = await start(MESOS);
		await enter(id, ANN);
		await getOrCreateAccount(GUILD, ANN);
		await lockEconomy(GUILD, "test");
		await end(id);

		expect(saidIn(discord.send.mock.lastCall)).toContain("is on its way");
		expect(await stored(id)).toMatchObject({ winnerIds: [ANN], prizeDueIds: [ANN], announcePending: false });
		const said = discord.send.mock.calls.length;

		await unlockEconomy(GUILD);
		await runDueGiveaways(discord.client);
		expect((await stored(id)).prizeDueIds).toEqual([ANN]);
		await letGo(id);
		await runDueGiveaways(discord.client);

		expect((await stored(id)).prizeDueIds).toEqual([]);
		expect((await account(ANN))?.wallet).toBe(5_500);
		expect(discord.send).toHaveBeenCalledTimes(said);
	});

	it("does not enter somebody who owns the title, and pays its price to whoever bought it since", async () => {
		const { id } = await start(TITLE);
		await setAccount(GUILD, BEN, { cosmetics: ["big_spender"] });
		expect((await enter(id, BEN)).kind).toBe("owned");

		await enter(id, ANN);
		await setAccount(GUILD, ANN, { cosmetics: ["big_spender"], wallet: 0 });
		await end(id);

		expect(await account(ANN)).toMatchObject({ cosmetics: ["big_spender"], wallet: 150_000 });
	});

	it("keeps a won pet waiting for somebody who has one, and swaps only the pet they agreed to give up", async () => {
		const { id } = await start(PHOENIX);
		await enter(id, ANN);
		await setAccount(GUILD, ANN, { pet: boughtPet("dog"), wallet: 0 });
		await end(id);

		expect((await account(ANN))?.pet?.petId).toBe("dog");
		expect(await stored(id)).toMatchObject({ prizeDueIds: [], prizeWaitingIds: [ANN] });
		expect(await petChoice(GUILD, id, ANN)).toMatchObject({ won: "phoenix", refund: 12_500 });
		await expect(collectPet(GUILD, id, ANN, "cat")).rejects.toThrow(/changed/);

		const presses = await Promise.allSettled([1, 2, 3].map(() => collectPet(GUILD, id, ANN, "dog")));
		expect(presses.some(({ status }) => status === "fulfilled")).toBe(true);
		expect(await account(ANN)).toMatchObject({ pet: { petId: "phoenix", gift: true }, wallet: 12_500 });
		expect((await stored(id)).prizeWaitingIds).toEqual([]);
	});

	it("gives a new winner the prize, leaves the last one theirs, and takes back a pet that was never collected", async () => {
		const { id } = await start(PHOENIX);
		await Promise.all([ANN, BEN].map((userId) => enter(id, userId)));
		await setAccount(GUILD, ANN, { pet: boughtPet("dog") });
		await setAccount(GUILD, BEN, { pet: boughtPet("dog") });
		await end(id);
		const [first = ""] = (await stored(id)).winnerIds;
		const second = first === ANN ? BEN : ANN;

		await expect(rerollGiveaway(discord.client, discord.guild, id, first, { mayGive: false })).rejects.toThrow(
			/Administrator/,
		);
		await rerollGiveaway(discord.client, discord.guild, id, first, ADMIN);

		expect(await stored(id)).toMatchObject({ winnerIds: [second], prizeDueIds: [], prizeWaitingIds: [second] });
		await expect(collectPet(GUILD, id, first, "dog")).rejects.toThrow(/Only the winners/);
	});

	it("asks Administrator to start one or change how many win, and nothing more to move its end", async () => {
		const manager = { mayGive: false };
		const draft = {
			channelId: CHANNEL,
			prize: "Prize",
			description: "",
			winnerCount: 1,
			durationMs: 60 * MINUTE_MS,
			startAt: null,
			hostedBy: HOST,
		};
		await expect(startGiveaway(discord.client, discord.guild, { ...draft, gift: TITLE }, manager)).rejects.toThrow(
			/Administrator/,
		);
		expect(await Giveaway.countDocuments()).toBe(0);

		const { id } = await start(TITLE);
		await expect(changeGiveaway(discord.client, discord.guild, id, { winnerCount: 20 }, manager)).rejects.toThrow(
			/Administrator/,
		);
		await expect(
			changeGiveaway(discord.client, discord.guild, id, { description: "Good luck" }, manager),
		).resolves.toMatchObject({ winnerCount: 1 });
	});

	it("opens no account for a winner who deleted their data before the prize arrived", async () => {
		const { id } = await start(MESOS);
		await enter(id, ANN);
		await lockEconomy(GUILD, "test");
		await end(id);
		await eraseUserData(ANN);
		await unlockEconomy(GUILD);
		await letGo(id);
		await runDueGiveaways(discord.client);

		expect(await stored(id)).toMatchObject({ prizeDueIds: [], prizeWaitingIds: [] });
		expect(await Economy.countDocuments({ userId: ANN })).toBe(0);
	});

	it("gives by hand what fits, and says why the rest does not", async () => {
		await giveByHand(GUILD, ANN, TITLE);
		await giveByHand(GUILD, ANN, PHOENIX);
		await giveByHand(GUILD, ANN, { kind: "item", id: "vault_lock", amount: 2 });
		expect(await account(ANN)).toMatchObject({
			cosmetics: ["big_spender"],
			pet: { petId: "phoenix", gift: true },
			inventory: [{ itemId: "vault_lock", quantity: 2 }],
			wallet: 500,
		});

		await expect(giveByHand(GUILD, ANN, TITLE)).rejects.toThrow(/already have that/);
		await expect(giveByHand(GUILD, ANN, PHOENIX)).rejects.toThrow(/already have a pet/);
		await expect(giveByHand(GUILD, ANN, { kind: "item", id: "vault_lock", amount: 1 })).rejects.toThrow(/that many/);
		await expect(giveByHand(GUILD, ANN, { kind: "title", id: "team_player", amount: 1 })).rejects.toThrow(
			UserFacingError,
		);
	});
});
