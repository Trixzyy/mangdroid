import { setAccount } from "../../helpers/economyAccount";
import { describeWithMongo } from "../../helpers/mongo";
import { UserFacingError } from "@core/errors";
import { Bounty } from "@database/models/bounty.schema";
import { addToBounty, findBounty, purgeBounties, setRaidMessage } from "@database/repositories/bountyRepository";
import { addInventoryItem, findAccount, getOrCreateAccount } from "@database/repositories/economyRepository";
import {
	beginRaid,
	callOffRaid,
	joinRaidAs,
	lockRaid,
	placeBounty,
	playRaid,
	raidTimer,
	recoverRaids,
	startRaid,
	sweepRaids,
} from "@lib/economy/bountyActions.util";
import { createMockClient } from "@tests/helpers/mocks";

jest.mock("@database/repositories/tuningRepository", () => ({
	getTuning: jest.fn(() => Promise.resolve({ robbing: true, bounties: true, petStrength: 100, startingWallet: 0 })),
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
	messages: { edit: jest.fn((..._args: unknown[]) => Promise.resolve({})) },
};
const client = createMockClient({ channels: { fetch: jest.fn(() => Promise.resolve(channel)) } } as never);

async function wallet(userId: string): Promise<number> {
	return (await findAccount(GUILD, userId))?.wallet ?? 0;
}

async function fund(userId: string, walletAmount: number, bank = 0): Promise<void> {
	await getOrCreateAccount(GUILD, userId);
	await setAccount(GUILD, userId, { wallet: walletAmount, bank });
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

		// 10% of 200,000 is 20,000; with the 20,000 pot that is 20,000 each.
		expect((await findAccount(GUILD, TARGET))?.bank).toBe(180_000);
		expect(await wallet(LEADER)).toBe(30_000);
		expect(await wallet(RAIDER)).toBe(30_000);
		const after = await findBounty(GUILD, TARGET);
		expect(after).toMatchObject({ status: "open", pot: 0, raid: null });
		expect(after?.lastRaidAt).not.toBeNull();
		await expect(beginRaid({ guildId: GUILD, channelId: CHANNEL, leaderId: LEADER, targetId: TARGET })).rejects.toThrow(
			"no bounty",
		);
	});

	/** A target is pinged a minute ahead, and one who emptied their bank used to cost the crew all of the loot. */
	it("takes the loot from the wallet when the target moved their bank there", async () => {
		await formed();
		await fund(TARGET, 200_000);
		await playRaid(client, GUILD, TARGET, () => 0);

		expect(await wallet(TARGET)).toBe(180_000);
		expect(await wallet(LEADER)).toBe(30_000);
	});

	/** "The crew took 0" read like a bug when a raid on somebody with nothing paid out the pot. */
	it("says the crew shares the bounty when the target has nothing to take", async () => {
		await formed();
		await fund(TARGET, 0);
		await playRaid(client, GUILD, TARGET, () => 0);

		const text = JSON.stringify(sent);
		expect(text).toContain("The crew shares the bounty of **20,000** mesos");
		expect(text).toContain("nothing was taken from them");
		expect(await wallet(LEADER)).toBe(20_000);
	});

	/** A raid used to end as an edit and a second message, and members asked for less of the bot in their chat. */
	it("draws the result over the forming raid, and posts it only when that message is gone", async () => {
		await formed();
		await setRaidMessage(GUILD, TARGET, "777");
		await playRaid(client, GUILD, TARGET, () => 0);
		expect(channel.messages.edit).toHaveBeenLastCalledWith("777", expect.anything());
		expect(JSON.stringify(channel.messages.edit.mock.calls.at(-1))).toContain("The raid succeeded");
		expect(sent).toHaveLength(0);

		await Bounty.deleteMany({}).exec();
		await formed();
		await setRaidMessage(GUILD, TARGET, "778");
		channel.messages.edit.mockRejectedValueOnce(new Error("Unknown Message"));
		await callOffRaid(client, GUILD, TARGET, "Whoever led it called it off.");
		expect(sent).toHaveLength(1);
		expect(JSON.stringify(sent)).toContain("Whoever led it called it off.");
	});

	it("shows a raid, pings only the target and plays it when its minute is up", async () => {
		await wanted();
		const show = jest.fn((_message: unknown) => Promise.resolve({ id: "777" }));
		await startRaid(client, { guildId: GUILD, channelId: CHANNEL, leaderId: LEADER, targetId: TARGET }, show);

		expect(show).toHaveBeenCalledWith(expect.objectContaining({ allowedMentions: { users: [TARGET] } }));
		expect((await findBounty(GUILD, TARGET))?.raid?.messageId).toBe("777");
		expect(client.timers.after).toHaveBeenCalledWith(raidTimer(GUILD, TARGET), 60_000, expect.any(Function));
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
