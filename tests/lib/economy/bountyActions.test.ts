import { describeWithMongo } from "../../helpers/mongo";
import { UserFacingError } from "@core/errors";
import { Bounty } from "@database/models/bounty.schema";
import { addToBounty, findBounty, purgeBounties } from "@database/repositories/bountyRepository";
import {
	addInventoryItem,
	adjustBank,
	adjustWallet,
	findAccount,
	getOrCreateAccount,
} from "@database/repositories/economyRepository";
import {
	beginRaid,
	callOffRaid,
	joinRaidAs,
	lockRaid,
	placeBounty,
	playRaid,
	recoverRaids,
	sweepRaids,
} from "@lib/economy/bountyActions.util";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/tuningRepository", () => ({
	getTuning: jest.fn(() => Promise.resolve({ robbing: true, bounties: true, petStrength: 100 })),
}));

const GUILD = "900000000000000003";
const TARGET = "100000000000000009";
const POSTER = "100000000000000005";
const LEADER = "100000000000000001";
const RAIDER = "100000000000000002";
const CHANNEL = "400000000000000001";

const sent: unknown[] = [];
const channel = {
	isTextBased: () => true,
	isSendable: () => true,
	send: jest.fn((message: unknown) => {
		sent.push(message);
		return Promise.resolve({});
	}),
	messages: { edit: jest.fn(() => Promise.resolve({})) },
};
const client = createMockClient({ channels: { fetch: jest.fn(() => Promise.resolve(channel)) } } as never);

async function wallet(userId: string): Promise<number> {
	return (await findAccount(GUILD, userId))?.wallet ?? 0;
}

async function fund(userId: string, walletAmount: number, bank = 0): Promise<void> {
	const account = await getOrCreateAccount(GUILD, userId);
	await adjustWallet(GUILD, userId, walletAmount - account.wallet);
	if (bank !== account.bank) await adjustBank(GUILD, userId, bank - account.bank);
}

/** A target worth raiding, a 20,000 pot on them, and a leader and one raider each holding 10,000. */
async function wanted(): Promise<void> {
	await fund(TARGET, 0, 200_000);
	await fund(POSTER, 20_000);
	await fund(LEADER, 10_000);
	await fund(RAIDER, 10_000);
	await placeBounty({ guildId: GUILD, posterId: POSTER, targetId: TARGET, amount: 20_000 });
}

async function formed(): Promise<void> {
	await wanted();
	await beginRaid({ guildId: GUILD, channelId: CHANNEL, leaderId: LEADER, targetId: TARGET });
	expect(await joinRaidAs(GUILD, TARGET, RAIDER)).toEqual({ kind: "joined", stake: 1000 });
}

beforeEach(() => {
	sent.length = 0;
	jest.clearAllMocks();
});

describeWithMongo("bounties", () => {
	it("pools every bounty on a member and takes it from the poster's wallet", async () => {
		await wanted();
		await fund(RAIDER, 6000);
		await placeBounty({ guildId: GUILD, posterId: RAIDER, targetId: TARGET, amount: 5000 });

		const record = await findBounty(GUILD, TARGET);
		expect(record?.pot).toBe(25_000);
		expect(record?.posters).toHaveLength(2);
		expect(await wallet(POSTER)).toBe(0);
		expect(await wallet(RAIDER)).toBe(1000);
	});

	it("refuses a target not worth enough, oneself, and a poster who cannot pay, charging nobody", async () => {
		await fund(TARGET, 0, 1000);
		await fund(POSTER, 5000);
		const place = (targetId: string, amount = 5000) =>
			placeBounty({ guildId: GUILD, posterId: POSTER, targetId, amount });

		await expect(place(TARGET)).rejects.toThrow("worth at least");
		await expect(place(POSTER)).rejects.toThrow("on yourself");
		await fund(TARGET, 0, 100_000);
		await expect(place(TARGET, 9000)).rejects.toThrow("in your wallet");
		expect(await wallet(POSTER)).toBe(5000);
	});

	/** The pot a raid plays for must not move under it, so a bounty placed mid-raid is handed straight back. */
	it("hands a bounty back while a raid on the target is under way", async () => {
		await formed();
		await fund(RAIDER, 9000);
		await expect(placeBounty({ guildId: GUILD, posterId: RAIDER, targetId: TARGET, amount: 5000 })).rejects.toThrow(
			"under way",
		);
		expect(await wallet(RAIDER)).toBe(9000);
		expect(await addToBounty(GUILD, TARGET, RAIDER, 5000)).toBeNull();
	});

	it("keeps posters and the target out of the crew", async () => {
		await wanted();
		await expect(beginRaid({ guildId: GUILD, channelId: CHANNEL, leaderId: POSTER, targetId: TARGET })).rejects.toThrow(
			"put money on them",
		);
		await beginRaid({ guildId: GUILD, channelId: CHANNEL, leaderId: LEADER, targetId: TARGET });

		expect(await joinRaidAs(GUILD, TARGET, TARGET)).toEqual({ kind: "target" });
		expect(await joinRaidAs(GUILD, TARGET, POSTER)).toEqual({ kind: "poster" });
		expect(await joinRaidAs(GUILD, TARGET, LEADER)).toEqual({ kind: "already" });
		expect(await wallet(LEADER)).toBe(9000);
	});

	it("pays a winning crew the take and the pot, with their stakes back", async () => {
		await formed();
		await playRaid(client, GUILD, TARGET, () => 0);

		// 5% of 200,000 is 10,000; with the 20,000 pot that is 15,000 each.
		expect((await findAccount(GUILD, TARGET))?.bank).toBe(190_000);
		expect(await wallet(LEADER)).toBe(25_000);
		expect(await wallet(RAIDER)).toBe(25_000);
		const after = await findBounty(GUILD, TARGET);
		expect(after).toMatchObject({ status: "open", pot: 0, raid: null });
		expect(after?.lastRaidAt).not.toBeNull();
		await expect(beginRaid({ guildId: GUILD, channelId: CHANNEL, leaderId: LEADER, targetId: TARGET })).rejects.toThrow(
			"no bounty",
		);
	});

	it("pays a losing crew's stakes to the target and the pot back less the fee", async () => {
		await formed();
		await playRaid(client, GUILD, TARGET, () => 0.99);

		expect(await wallet(TARGET)).toBe(2000);
		expect(await wallet(LEADER)).toBe(9000);
		expect(await wallet(POSTER)).toBe(18_000);
		expect(await findBounty(GUILD, TARGET)).toMatchObject({ status: "open", pot: 0, posters: [] });
	});

	it("lets the target spend a Vault Lock to stop the raid, keeping the bounty on them", async () => {
		await formed();
		await expect(lockRaid(client, GUILD, TARGET)).rejects.toThrow("no Vault Lock");
		await addInventoryItem(GUILD, TARGET, { itemId: "vault_lock", name: "Vault Lock", emoji: "🛡️", quantity: 1 });

		await lockRaid(client, GUILD, TARGET);

		expect(await wallet(LEADER)).toBe(10_000);
		expect(await wallet(RAIDER)).toBe(10_000);
		expect(await findBounty(GUILD, TARGET)).toMatchObject({ status: "open", pot: 20_000 });
		expect((await findAccount(GUILD, TARGET))?.inventory.find((item) => item.itemId === "vault_lock")).toBeUndefined();
		// Another lock pressed after the raid is over is handed back.
		await addInventoryItem(GUILD, TARGET, { itemId: "vault_lock", name: "Vault Lock", emoji: "🛡️", quantity: 1 });
		await expect(lockRaid(client, GUILD, TARGET)).rejects.toThrow("still yours");
		expect((await findAccount(GUILD, TARGET))?.inventory.find((item) => item.itemId === "vault_lock")?.quantity).toBe(
			1,
		);
	});

	it("holds at most two Vault Locks", async () => {
		await getOrCreateAccount(GUILD, TARGET);
		const lock = { itemId: "vault_lock", name: "Vault Lock", emoji: "🛡️", quantity: 1 };
		expect(await addInventoryItem(GUILD, TARGET, lock, 2)).not.toBeNull();
		expect(await addInventoryItem(GUILD, TARGET, lock, 2)).not.toBeNull();
		expect(await addInventoryItem(GUILD, TARGET, lock, 2)).toBeNull();
	});

	it("calls off a crew that is too small, and one the bot restarted under, with every stake back", async () => {
		await wanted();
		await beginRaid({ guildId: GUILD, channelId: CHANNEL, leaderId: LEADER, targetId: TARGET });
		await playRaid(client, GUILD, TARGET, () => 0);
		expect(await wallet(LEADER)).toBe(10_000);
		expect((await findBounty(GUILD, TARGET))?.lastRaidAt).not.toBeNull();

		await Bounty.updateOne({ guildId: GUILD, targetId: TARGET }, { $set: { lastRaidAt: null } }).exec();
		await beginRaid({ guildId: GUILD, channelId: CHANNEL, leaderId: LEADER, targetId: TARGET });
		await recoverRaids(client);
		expect(await wallet(LEADER)).toBe(10_000);
		// A restart is not the target's raid for the day.
		expect(await findBounty(GUILD, TARGET)).toMatchObject({ status: "open", pot: 20_000, lastRaidAt: null });
		expect(await callOffRaid(client, GUILD, TARGET, "gone")).toBe(false);
	});

	it("gives back a raid the database went away under, and leaves one still forming alone", async () => {
		await formed();
		await sweepRaids(client);
		expect((await findBounty(GUILD, TARGET))?.status).toBe("raiding");

		await sweepRaids(client, Date.now() + 15 * 60_000);
		expect(await wallet(LEADER)).toBe(10_000);
		expect(await wallet(RAIDER)).toBe(10_000);
		expect(await findBounty(GUILD, TARGET)).toMatchObject({ status: "open", pot: 20_000 });
	});

	it("refuses a raid on somebody raided in the last day", async () => {
		await wanted();
		await Bounty.updateOne({ guildId: GUILD, targetId: TARGET }, { $set: { lastRaidAt: new Date() } }).exec();
		await expect(beginRaid({ guildId: GUILD, channelId: CHANNEL, leaderId: LEADER, targetId: TARGET })).rejects.toThrow(
			UserFacingError,
		);
	});

	it("hands every pot and stake back when the bot leaves the server", async () => {
		await formed();
		await purgeBounties(GUILD);

		expect(await wallet(POSTER)).toBe(20_000);
		expect(await wallet(LEADER)).toBe(10_000);
		expect(await wallet(RAIDER)).toBe(10_000);
		expect(await findBounty(GUILD, TARGET)).toBeNull();
	});
});
