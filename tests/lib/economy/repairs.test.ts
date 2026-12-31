import { setAccount } from "../../helpers/economyAccount";
import { describeWithMongo } from "../../helpers/mongo";
import { DAY_MS, KITS } from "@config/constants";
import { type InventoryItem } from "@database/models/economy.schema";
import { findAccount, getOrCreateAccount, giveKit, wearTool } from "@database/repositories/economyRepository";
import { TOOLS } from "@lib/economy/gathering.util";
import { repairScreen, useKit } from "@lib/economy/repairActions.util";
import { repairOf, toolStates } from "@lib/economy/repairs.util";
import { JOBS } from "@lib/economy/shop.util";
import { jobNeeds } from "@lib/economy/shopEntries.util";

const GUILD = "900000000000000006";
const ALICE = "100000000000000006";
const BOB = "100000000000000007";
const NOW = Date.UTC(2026, 11, 8, 12);
const TODAY = "2026-12-08";

const tool = (itemId: string, fields: Partial<InventoryItem> = {}): InventoryItem => ({
	itemId,
	name: itemId,
	emoji: "🎣",
	quantity: 1,
	purchasedAt: new Date(NOW),
	...fields,
});

describe("a repair kit", () => {
	it("gives a tool at most as many uses over its life as it had when new", () => {
		const lives = Object.fromEntries(TOOLS.map(({ itemId }) => [itemId, repairOf(itemId)?.most]));
		expect(lives).toEqual({ fishing_rod: 6, carbon_rod: 20, hunting_rifle: 13, starter_rod: undefined });
		for (const { itemId } of TOOLS) {
			const { most = 0, gives = 0, full = 0 } = repairOf(itemId) ?? {};
			expect(most * gives).toBeLessThanOrEqual(full);
		}
	});

	it("says why it is no use, and offers itself when it is", () => {
		const problem = (item: InventoryItem, repairedOn: string | null = null): string | undefined =>
			toolStates({ inventory: [item], repairedOn }, TODAY)[0]?.problem;
		expect(problem(tool("fishing_rod"))).toBe("As good as new");
		expect(problem(tool("fishing_rod", { uses: 51 }))).toContain("Hardly worn");
		expect(problem(tool("fishing_rod", { uses: 50 }))).toBeUndefined();
		expect(problem(tool("fishing_rod", { uses: 50, repairs: 6 }))).toContain("as often as it can be");
		expect(problem(tool("fishing_rod", { uses: 50 }), TODAY)).toContain("One repair a day");
		expect(problem(tool("fishing_rod", { uses: 50 }), "2026-12-07")).toBeUndefined();
		expect(problem(tool("starter_rod", { uses: 2 }))).toBe("Too simple to repair");
		expect(toolStates({ inventory: [tool("laptop"), tool("fishing_rod", { quantity: 0 })] }, TODAY)).toEqual([]);
	});

	it("shows whose tools they are, and no button that works without a kit", () => {
		const bench = { userId: BOB, name: "bob_*", tools: { inventory: [tool("fishing_rod", { uses: 20 })] } };
		const screen = (kits: number): string => JSON.stringify(repairScreen(kits, bench, ALICE, NOW));
		expect(screen(1)).toContain("20 of 60 left");
		expect(screen(1)).toContain("bob");
		expect(screen(1)).toContain('"disabled":false');
		expect(screen(0)).toContain('"disabled":true');
		const nothing = repairScreen(1, { userId: ALICE, tools: { inventory: [] } }, ALICE, NOW);
		expect(JSON.stringify(nothing)).toContain("no rod or rifle");
	});
});

describe("the new jobs", () => {
	const job = (id: string) => JOBS.find((entry) => entry.id === id)!;

	it("asks a Ranger for ten shifts and any rod or rifle, and a Mechanic for the shifts alone", () => {
		expect(jobNeeds(job("ranger"), [], 10)).toContain("a fishing rod or a hunting rifle");
		for (const id of ["starter_rod", "carbon_rod", "hunting_rifle"])
			expect(jobNeeds(job("ranger"), [id], 10)).toBeNull();
		expect(jobNeeds(job("ranger"), ["fishing_rod"], 9)).toContain("10 shifts");
		expect(jobNeeds(job("mechanic"), [], 9)).toContain("10 shifts");
		expect(jobNeeds(job("mechanic"), [], 10)).toBeNull();
	});
});

describeWithMongo("repairing", () => {
	const account = async (id: string) => (await findAccount(GUILD, id))!;

	beforeEach(async () => {
		await Promise.all([getOrCreateAccount(GUILD, ALICE), getOrCreateAccount(GUILD, BOB)]);
	});

	it("holds three kits and no more", async () => {
		const given = await Promise.all(Array.from({ length: 6 }, () => giveKit(GUILD, ALICE, KITS.held)));
		expect(given.filter(Boolean)).toHaveLength(3);
		expect((await account(ALICE)).kits).toBe(3);
	});

	it("repairs a friend's rod once a day, however many try, and gives the others their kit back", async () => {
		const mechanics = Array.from({ length: 8 }, (_, index) => `20000000000000000${String(index)}`);
		for (const id of mechanics) await setAccount(GUILD, id, { kits: 1 });
		await setAccount(GUILD, BOB, { inventory: [tool("fishing_rod", { uses: 20 })] });

		const tries = await Promise.allSettled(mechanics.map((id) => useKit(GUILD, id, BOB, "fishing_rod", NOW)));
		expect(tries.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
		expect((await account(BOB)).inventory[0]).toMatchObject({ uses: 30, repairs: 1 });
		const left = await Promise.all(mechanics.map(async (id) => (await account(id)).kits ?? 0));
		expect(left.reduce((sum, kits) => sum + kits, 0)).toBe(7);
	});

	it("stops at thirteen repairs on a rifle, and starts again only with the next one", async () => {
		await setAccount(GUILD, ALICE, { kits: 99, inventory: [tool("hunting_rifle", { quantity: 2, uses: 1 })] });
		for (let day = 0; day < 13; day += 1) await useKit(GUILD, ALICE, ALICE, "hunting_rifle", NOW + day * DAY_MS);
		expect((await account(ALICE)).inventory[0]).toMatchObject({ uses: 40, repairs: 13 });
		await setAccount(GUILD, ALICE, { "inventory.0.uses": 1 } as never);
		await expect(useKit(GUILD, ALICE, ALICE, "hunting_rifle", NOW + 13 * DAY_MS)).rejects.toThrow(/as often/);
		expect((await account(ALICE)).kits).toBe(86);

		expect(await wearTool(GUILD, ALICE, "hunting_rifle", 40)).toBe("broke");
		const [spare] = (await account(ALICE)).inventory;
		expect(spare).toMatchObject({ quantity: 1 });
		expect(spare?.repairs).toBeUndefined();
	});

	it("needs a kit", async () => {
		await setAccount(GUILD, ALICE, { kits: 0, inventory: [tool("fishing_rod", { uses: 5 })] });
		await expect(useKit(GUILD, ALICE, ALICE, "fishing_rod", NOW)).rejects.toThrow(/no repair kit/);
		expect((await account(ALICE)).inventory[0]?.uses).toBe(5);
	});
});
