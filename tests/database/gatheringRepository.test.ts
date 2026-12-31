import { setAccount } from "../helpers/economyAccount";
import { describeWithMongo } from "../helpers/mongo";
import { Economy } from "@database/models/economy.schema";
import {
	addInventoryItem,
	addToBag,
	claimScout,
	drinkLuck,
	findAccount,
	getOrCreateAccount,
	logCatch,
	offerScout,
	sellCatches,
	takeBait,
	addBait,
	takeCatches,
	takeWalletShare,
	useLuck,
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

		const wallet = (await findAccount(GUILD, ALICE))?.wallet ?? 0;
		const sell = () => sellCatches(GUILD, ALICE, "sardine", (quantity) => quantity * 30);
		const sales = await Promise.all([sell(), sell()]);
		expect(sales.map(({ sold }) => sold).sort()).toEqual([0, 2]);
		expect(await findAccount(GUILD, ALICE)).toMatchObject({
			wallet: wallet + 60,
			bag: [{ itemId: "tuna", quantity: 1 }],
		});
	});

	/** Whatever is caught between counting a stack and selling it is paid for too, not taken for nothing. */
	it("pays for a catch that joins the stack while it is being sold", async () => {
		await addToBag(GUILD, ALICE, "tuna", 50);
		const wallet = (await findAccount(GUILD, ALICE))?.wallet ?? 0;
		const [sale] = await Promise.all([
			sellCatches(GUILD, ALICE, "tuna", (quantity) => quantity * 10),
			addToBag(GUILD, ALICE, "tuna", 50),
		]);
		const after = await findAccount(GUILD, ALICE);
		expect(after?.wallet).toBe(wallet + sale.sold * 10);
		expect(sale.sold + (after?.bag?.[0]?.quantity ?? 0)).toBe(2);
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
		await offerScout(GUILD, ALICE, at, ["park", "attic", "mine"]);

		const claims = await Promise.all([claimScout(GUILD, ALICE, at, "park"), claimScout(GUILD, ALICE, at, "mine")]);

		expect(claims.filter(Boolean)).toHaveLength(1);
		expect(await claimScout(GUILD, ALICE, new Date(at.getTime() + 1), "park")).toBe(false);
	});

	/** A custom ID can be forged, so only a place the trip offered may be claimed for it. */
	it("refuses a place the trip did not offer, and leaves the trip for one it did", async () => {
		const at = new Date(1_800_000_000_000);
		await offerScout(GUILD, ALICE, at, ["park", "attic", "mine"]);

		expect(await claimScout(GUILD, ALICE, at, "plantation")).toBe(false);
		expect(await claimScout(GUILD, ALICE, at, "attic")).toBe(true);
	});

	it("takes a share of the wallet up to the cap, and nothing from an empty one", async () => {
		await setAccount(GUILD, ALICE, { wallet: 10_000 });
		expect(await takeWalletShare(GUILD, ALICE, 0.15, 5000)).toBe(1500);
		await setAccount(GUILD, ALICE, { wallet: 100_000 });
		expect(await takeWalletShare(GUILD, ALICE, 0.15, 5000)).toBe(5000);
		expect((await findAccount(GUILD, ALICE))?.wallet).toBe(95_000);

		await setAccount(GUILD, ALICE, { wallet: 0 });
		expect(await takeWalletShare(GUILD, ALICE, 0.15, 5000)).toBe(0);
		expect((await findAccount(GUILD, ALICE))?.wallet).toBe(0);
	});

	it("takes catches only while there are that many", async () => {
		await addToBag(GUILD, ALICE, "tuna", 50);
		await addToBag(GUILD, ALICE, "tuna", 50);
		expect(await takeCatches(GUILD, ALICE, { itemId: "tuna", quantity: 3 }, 300)).toBe(false);
		expect(await takeCatches(GUILD, ALICE, { itemId: "tuna", quantity: 2 }, 200)).toBe(true);
		expect((await findAccount(GUILD, ALICE))?.bag).toEqual([]);
	});

	it("keeps the count and the biggest of each catch, and answers the log as it was", async () => {
		expect(await logCatch(GUILD, ALICE, "tuna", 1, 120)).toBeUndefined();
		expect(await logCatch(GUILD, ALICE, "tuna", 2, 90)).toEqual({ tuna: { count: 1, best: 120 } });
		expect((await findAccount(GUILD, ALICE))?.catchLog).toEqual({ tuna: { count: 3, best: 120 } });
	});

	it("drinks one item once, adds more of the same, and refuses another while it works", async () => {
		const smoothie = { itemId: "mango_smoothie", luck: 20, uses: 10 };
		const mango = { itemId: "golden_mango", luck: 40, uses: 25 };
		await addInventoryItem(GUILD, ALICE, { itemId: "mango_smoothie", name: "S", emoji: "🥤", quantity: 1 });
		await addInventoryItem(GUILD, ALICE, { itemId: "golden_mango", name: "G", emoji: "🥭", quantity: 1 });

		const drunk = await Promise.all([drinkLuck(GUILD, ALICE, smoothie, 100), drinkLuck(GUILD, ALICE, smoothie, 100)]);
		expect(drunk.filter(Boolean)).toHaveLength(1);
		expect((await findAccount(GUILD, ALICE))?.luckBoost).toEqual({ itemId: "mango_smoothie", luck: 20, left: 10 });
		expect(await drinkLuck(GUILD, ALICE, mango, 100)).toBe(false);

		await addInventoryItem(GUILD, ALICE, { itemId: "mango_smoothie", name: "S", emoji: "🥤", quantity: 1 });
		expect(await drinkLuck(GUILD, ALICE, smoothie, 15)).toBe(false);
		expect(await drinkLuck(GUILD, ALICE, smoothie, 20)).toBe(true);

		for (let left = 19; left >= 0; left -= 1) expect((await useLuck(GUILD, ALICE))?.left).toBe(left);
		expect(await useLuck(GUILD, ALICE)).toBeNull();
		expect(await drinkLuck(GUILD, ALICE, mango, 100)).toBe(true);
		expect((await findAccount(GUILD, ALICE))?.inventory).toEqual([]);
	});
});
