import { describeWithMongo } from "../helpers/mongo";
import { Economy } from "@database/models/economy.schema";
import { adjustWallet } from "@database/repositories/economyRepository";
import {
	addGear,
	claimHeist,
	findHeist,
	joinCrew,
	openHeist,
	purgeHeists,
	refundHeist,
	takeFromCrew,
	takeGear,
} from "@database/repositories/heistRepository";

const GUILD = "111111111111111111";
const LEADER = "222222222222222222";

const start = () => ({
	guildId: GUILD,
	channelId: "444444444444444444",
	leaderId: LEADER,
	stake: 500,
	startsAt: new Date(Date.now() + 60_000),
});

describeWithMongo("heistRepository", () => {
	it("holds one heist per server", async () => {
		expect(await openHeist(start())).not.toBeNull();
		expect(await openHeist({ ...start(), leaderId: "333333333333333333" })).toBeNull();
	});

	/** The crew limit was read before each join awaited the wallet, so a crowd could pass it together. */
	it("lets exactly as many in as there is room for, however many press at once", async () => {
		await openHeist(start());
		const joiners = Array.from({ length: 25 }, (_, index) => String(500000000000000000n + BigInt(index)));

		const joined = await Promise.all(joiners.map((userId) => joinCrew(GUILD, userId, 500, 5)));

		expect(joined.filter((record) => record !== null)).toHaveLength(4);
		expect((await findHeist(GUILD))?.crew).toHaveLength(5);
		expect(await joinCrew(GUILD, LEADER, 500, 10)).toBeNull();
	});

	it("lets nobody in with a stake paid for the heist before", async () => {
		await openHeist(start());
		expect(await joinCrew(GUILD, "333333333333333333", 400, 5)).toBeNull();
	});

	it("is claimed to play once, and lets each member be settled once", async () => {
		await openHeist(start());
		const claims = await Promise.all([claimHeist(GUILD), claimHeist(GUILD)]);
		expect(claims.filter((record) => record !== null)).toHaveLength(1);
		expect(await joinCrew(GUILD, "333333333333333333", 500, 5)).toBeNull();

		const takes = await Promise.all([
			takeFromCrew(GUILD, LEADER, "heist-lost"),
			takeFromCrew(GUILD, LEADER, "heist-lost"),
		]);
		expect(takes.filter(Boolean)).toHaveLength(1);
	});

	it("takes one gear purchase from the crew, settles it once, and refunds it with the stakes", async () => {
		await openHeist(start());
		const gear = { userId: LEADER, held: 125 };
		expect(await addGear(GUILD, { userId: "333333333333333333", held: 125 })).toBeNull();
		const bought = await Promise.all([addGear(GUILD, gear), addGear(GUILD, gear)]);
		expect(bought.filter((record) => record !== null)).toHaveLength(1);

		const taken = await Promise.all([takeGear(GUILD, gear, 100), takeGear(GUILD, gear, 100)]);
		expect(taken.filter(Boolean)).toHaveLength(1);

		await addGear(GUILD, gear);
		await adjustWallet(GUILD, LEADER, 0, "daily");
		const before = (await Economy.findOne({ guildId: GUILD, userId: LEADER }).lean())?.wallet ?? 0;
		await refundHeist(GUILD);
		const after = (await Economy.findOne({ guildId: GUILD, userId: LEADER }).lean())?.wallet ?? 0;
		expect(after - before).toBe(500 + 125);
	});

	it("gives every held stake back when it is refunded or the server is left", async () => {
		await openHeist(start());
		await joinCrew(GUILD, "333333333333333333", 500, 5);

		expect(await refundHeist(GUILD)).toEqual([LEADER, "333333333333333333"]);
		expect(await findHeist(GUILD)).toBeNull();
		const wallets = await Economy.find({ guildId: GUILD }).lean();
		expect(wallets).toHaveLength(2);
		expect(wallets.every((account) => account.wallet >= 500)).toBe(true);

		await openHeist(start());
		await purgeHeists(GUILD);
		expect(await findHeist(GUILD)).toBeNull();
	});
});
