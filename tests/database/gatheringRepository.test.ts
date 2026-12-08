import { describeWithMongo } from "../helpers/mongo";
import { Economy } from "@database/models/economy.schema";
import {
	addInventoryItem,
	addToBag,
	claimScout,
	findAccount,
	getOrCreateAccount,
	offerScout,
	takeBait,
	addBait,
	takeStack,
	wearTool,
} from "@database/repositories/economyRepository";

const GUILD = "111111111111111111";
const ALICE = "222222222222222222";

const inventory = async (): Promise<{ itemId: string; quantity: number; uses?: number }[]> =>
	((await findAccount(GUILD, ALICE))?.inventory ?? []).map(({ itemId, quantity, uses }) => ({
		itemId,
		quantity,
		...(uses === undefined || uses === null ? {} : { uses }),
	}));

describeWithMongo("gathering's writes", () => {
	beforeEach(async () => {
		await getOrCreateAccount(GUILD, ALICE);
	});

	/** A rod bought before tools wore out has no count; its first cast starts one rather than breaking it. */
	it("counts a fresh tool down, breaks it on its last use, and starts the next one fresh", async () => {
		await addInventoryItem(GUILD, ALICE, { itemId: "fishing_rod", name: "Fishing Rod", emoji: "🎣", quantity: 2 });

		expect(await wearTool(GUILD, ALICE, "fishing_rod", 3)).toBe("used");
		expect(await inventory()).toEqual([{ itemId: "fishing_rod", quantity: 2, uses: 2 }]);
		expect(await wearTool(GUILD, ALICE, "fishing_rod", 3)).toBe("used");
		expect(await wearTool(GUILD, ALICE, "fishing_rod", 3)).toBe("broke");
		expect(await inventory()).toEqual([{ itemId: "fishing_rod", quantity: 1 }]);

		for (let use = 0; use < 2; use += 1) await wearTool(GUILD, ALICE, "fishing_rod", 3);
		expect(await wearTool(GUILD, ALICE, "fishing_rod", 3)).toBe("broke");
		expect(await inventory()).toEqual([]);
		expect(await wearTool(GUILD, ALICE, "fishing_rod", 3)).toBe("none");
	});

	/** Two casts at once on the last use may break the rod once, never use a rod that is not there. */
	it("never uses more than a tool has, whatever arrives at once", async () => {
		await addInventoryItem(GUILD, ALICE, { itemId: "hunting_rifle", name: "Rifle", emoji: "🏹", quantity: 1 });

		const results = await Promise.all(
			Array.from({ length: 6 }, async () => wearTool(GUILD, ALICE, "hunting_rifle", 4)),
		);

		const uses = results.filter((result) => result !== "none").length;
		expect(uses).toBeLessThanOrEqual(4);
		expect(results.filter((result) => result === "broke").length).toBeLessThanOrEqual(1);
		expect(await inventory()).toEqual(uses === 4 ? [] : [expect.objectContaining({ itemId: "hunting_rifle" })]);
	});

	it("stacks catches of a kind, refuses a new kind once the bag is full, and sells a stack once", async () => {
		expect(await addToBag(GUILD, ALICE, "sardine", 2)).toBe(true);
		expect(await addToBag(GUILD, ALICE, "sardine", 2)).toBe(true);
		expect(await addToBag(GUILD, ALICE, "tuna", 2)).toBe(true);
		expect(await addToBag(GUILD, ALICE, "salmon", 2)).toBe(false);
		expect((await findAccount(GUILD, ALICE))?.bag).toEqual([
			{ itemId: "sardine", quantity: 2 },
			{ itemId: "tuna", quantity: 1 },
		]);

		const [first, second] = await Promise.all([takeStack(GUILD, ALICE, "sardine"), takeStack(GUILD, ALICE, "sardine")]);
		expect([first, second].sort()).toEqual([0, 2]);
		expect((await findAccount(GUILD, ALICE))?.bag).toEqual([{ itemId: "tuna", quantity: 1 }]);
	});

	/** Two first catches of a kind at once must make one stack of two, not two stacks. */
	it("makes one stack when the first two of a kind arrive together", async () => {
		await Promise.all([addToBag(GUILD, ALICE, "rabbit", 50), addToBag(GUILD, ALICE, "rabbit", 50)]);
		expect((await findAccount(GUILD, ALICE))?.bag).toEqual([{ itemId: "rabbit", quantity: 2 }]);
	});

	it("starts an older record's bag from nothing", async () => {
		await Economy.collection.updateOne({ guildId: GUILD, userId: ALICE }, { $unset: { bag: "" } });
		expect(await addToBag(GUILD, ALICE, "deer", 50)).toBe(true);
		expect((await findAccount(GUILD, ALICE))?.bag).toEqual([{ itemId: "deer", quantity: 1 }]);
	});

	it("uses bait one at a time and never below none", async () => {
		await addBait(GUILD, ALICE, 1);
		expect(await takeBait(GUILD, ALICE)).toBe(true);
		expect(await takeBait(GUILD, ALICE)).toBe(false);
		expect((await findAccount(GUILD, ALICE))?.bait).toBe(0);
	});

	/** Pressing two places, or one place twice, must pay one trip. */
	it("lets only the first press on a scouting trip claim it", async () => {
		const at = new Date(1_800_000_000_000);
		await offerScout(GUILD, ALICE, at);

		const claims = await Promise.all([claimScout(GUILD, ALICE, at), claimScout(GUILD, ALICE, at)]);

		expect(claims.filter(Boolean)).toHaveLength(1);
		expect(await claimScout(GUILD, ALICE, new Date(at.getTime() + 1))).toBe(false);
	});
});
