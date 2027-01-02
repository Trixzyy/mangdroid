import { UserFacingError } from "@core/errors";
import { type EconomyAccount } from "@database/models/economy.schema";
import * as repository from "@database/repositories/economyRepository";
import * as stashRepository from "@database/repositories/mangoStashRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import {
	finishScout,
	gather,
	gatherText,
	scoutText,
	sellBag,
	sellStack,
	startScout,
	titleWonBy,
	useItem,
} from "@lib/economy/gatherActions.util";

jest.mock("@database/repositories/economyRepository");
jest.mock("@database/repositories/mangoStashRepository");
jest.mock("@database/repositories/tuningRepository");

const repo = jest.mocked(repository);
const stash = jest.mocked(stashRepository);
const GUILD = "111111111111111111";
const ALICE = "222222222222222222";
const NOW = Date.UTC(2026, 11, 7, 12);
const MINUTE = 60_000;

function account(overrides: Record<string, unknown> = {}): EconomyAccount {
	return {
		guildId: GUILD,
		userId: ALICE,
		wallet: 0,
		inventory: [{ itemId: "fishing_rod", name: "Fishing Rod", emoji: "🎣", quantity: 1, uses: 10 }],
		bag: [],
		lastFished: null,
		lastHunted: null,
		lastScouted: null,
		...overrides,
	} as unknown as EconomyAccount;
}

beforeEach(() => {
	jest.mocked(getTuning).mockResolvedValue({ paceRate: 100, gatherRate: 100 } as never);
	repo.getOrCreateAccount.mockResolvedValue(account());
	repo.claimCooldown.mockResolvedValue(true);
	repo.wearTool.mockResolvedValue("used");
	repo.takeBait.mockResolvedValue(false);
	repo.addToBag.mockResolvedValue(true);
	repo.claimScout.mockResolvedValue(true);
	repo.sellCatches.mockResolvedValue({ sold: 0, coins: 0 });
	repo.useLuck.mockResolvedValue(null);
	repo.logCatch.mockResolvedValue(undefined);
});

describe("gather", () => {
	it("claims the cooldown, wears the rod and bags the catch", async () => {
		const result = await gather(GUILD, ALICE, "fish", () => 0.5, NOW);

		expect(repo.claimCooldown).toHaveBeenCalledWith(GUILD, ALICE, "fish", null, new Date(NOW));
		expect(repo.wearTool).toHaveBeenCalledWith(GUILD, ALICE, "fishing_rod", 60);
		expect(repo.addToBag).toHaveBeenCalledWith(GUILD, ALICE, result.caught.id, 50);
		expect(result).toMatchObject({ wear: "used", left: 10, baited: false, readyAt: NOW + 15 * MINUTE });
		expect(gatherText(result, 100)).toContain("10 uses left");
	});

	it("refuses without a tool, and before the wait is over, and takes nothing", async () => {
		repo.getOrCreateAccount.mockResolvedValueOnce(account({ inventory: [] }));
		await expect(gather(GUILD, ALICE, "hunt", () => 0.5, NOW)).rejects.toThrow(/Hunting Rifle/);

		repo.getOrCreateAccount.mockResolvedValueOnce(account({ lastFished: new Date(NOW - MINUTE) }));
		await expect(gather(GUILD, ALICE, "fish", () => 0.5, NOW)).rejects.toThrow(/14m/);

		repo.claimCooldown.mockResolvedValueOnce(false);
		await expect(gather(GUILD, ALICE, "fish", () => 0.5, NOW)).rejects.toBeInstanceOf(UserFacingError);
		expect(repo.wearTool).not.toHaveBeenCalled();
	});

	/** A cast already claimed must not pay when the rod went in between. */
	it("refuses when the tool went missing after the cooldown was claimed", async () => {
		repo.wearTool.mockResolvedValueOnce("none");
		await expect(gather(GUILD, ALICE, "fish", () => 0.5, NOW)).rejects.toThrow(/went missing/);
		expect(repo.addToBag).not.toHaveBeenCalled();
	});

	it("says when the tool broke and how many are left, uses bait, and sells on the spot with a full bag", async () => {
		repo.wearTool.mockResolvedValueOnce("broke");
		repo.takeBait.mockResolvedValueOnce(true);
		repo.addToBag.mockResolvedValueOnce(false);
		repo.getOrCreateAccount.mockResolvedValueOnce(account()).mockResolvedValueOnce(account({ inventory: [] }));

		const result = await gather(GUILD, ALICE, "fish", () => 0, NOW);

		expect(result.baited).toBe(true);
		expect(result.caught.rarity).not.toBe("junk");
		expect(repo.adjustWallet).toHaveBeenCalledWith(GUILD, ALICE, result.soldFor, "catch-sold");
		const text = gatherText(result, 100);
		expect(text).toContain("bait");
		expect(text).toContain("sold on the spot");
		expect(text).toContain("wore out");
		expect(text).toContain("/shop");
	});

	/** A legendary is swift and a finder: shorter waits, a second catch now and then, and its boost on a quick sale. */
	it("lets a looked-after pet shorten the wait, find a second catch and boost what sells on the spot", async () => {
		const fed = new Date(NOW);
		const pet = { petId: "phoenix", happiness: 100, hunger: 100, lastFed: fed, lastWalked: fed };
		repo.getOrCreateAccount.mockResolvedValue(account({ pet }));
		repo.addToBag.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

		const result = await gather(GUILD, ALICE, "fish", () => 0.1, NOW);

		expect(result.found).toBe(true);
		expect(result.readyAt).toBe(NOW + 15 * MINUTE * 0.9);
		expect(result.soldFor).toBe(Math.floor(result.caught.price * 1.3));
		expect(gatherText(result, 100)).toContain("sniffed out a second");
	});

	it("runs a tool's own action from the inventory, and refuses anything else", async () => {
		expect((await useItem(GUILD, ALICE, "fishing_rod", () => 0.5)).note).toContain("You caught");
		await expect(useItem(GUILD, ALICE, "laptop", () => 0.5)).rejects.toThrow(/not something you can use/);
	});
});

describe("scouting", () => {
	it("claims the cooldown and remembers the offer", async () => {
		const start = await startScout(GUILD, ALICE, () => 0.2, NOW);

		expect(start.places).toHaveLength(3);
		expect(repo.offerScout).toHaveBeenCalledWith(
			GUILD,
			ALICE,
			new Date(NOW),
			start.places.map((place) => place.id),
		);
		expect(start.readyAt).toBe(NOW + 20 * MINUTE);
	});

	it("pays the trip and hands over what it found", async () => {
		const rolls = [0.5, 0.5, 0.005];
		const result = await finishScout(GUILD, ALICE, "park", new Date(NOW), () => rolls.shift() ?? 0);

		expect(result).toMatchObject({ find: "padlock" });
		expect(repo.adjustWallet).toHaveBeenCalledWith(GUILD, ALICE, result.coins, "scout-trip");
		expect(repo.addInventoryItem).toHaveBeenCalledWith(GUILD, ALICE, expect.objectContaining({ itemId: "padlock" }));
		expect(scoutText(result)).toContain("Padlock");

		const baitRolls = [0.5, 0.5, 0.07];
		const bait = await finishScout(GUILD, ALICE, "park", new Date(NOW), () => baitRolls.shift() ?? 0);
		expect(bait.find).toBe("bait");
		expect(repo.addBait).toHaveBeenCalledWith(GUILD, ALICE, 2);
		expect(scoutText({ ...bait, coins: 0, find: "bait" })).toContain("empty-handed");
	});

	it("refuses an unknown place and a trip already taken", async () => {
		await expect(finishScout(GUILD, ALICE, "moon", new Date(NOW), () => 0)).rejects.toThrow(/not on the map/);
		repo.claimScout.mockResolvedValueOnce(false);
		await expect(finishScout(GUILD, ALICE, "park", new Date(NOW), () => 0)).rejects.toThrow(/already been/);
		expect(repo.adjustWallet).not.toHaveBeenCalled();
	});
});

describe("selling", () => {
	it("sells each stack it holds, paying for what was taken", async () => {
		repo.getOrCreateAccount.mockResolvedValueOnce(
			account({
				bag: [
					{ itemId: "sardine", quantity: 2 },
					{ itemId: "tuna", quantity: 1 },
				],
			}),
		);
		const held: Record<string, number> = { sardine: 2, tuna: 1 };
		repo.sellCatches.mockImplementation((_guild, _user, itemId, worth) =>
			Promise.resolve({ sold: held[itemId] ?? 0, coins: worth(held[itemId] ?? 0) }),
		);

		expect(await sellBag(GUILD, ALICE)).toEqual({ sold: 3, coins: 470, note: "" });
		expect(repo.sellCatches).toHaveBeenCalledTimes(2);
	});

	/** A second press on Sell finds the stack gone and pays nothing. */
	it("pays nothing for a stack already sold or a kind it does not know", async () => {
		expect(await sellStack(GUILD, ALICE, "sardine")).toEqual({ sold: 0, coins: 0, note: "" });
		expect(await sellStack(GUILD, ALICE, "unknown")).toEqual({ sold: 0, coins: 0, note: "" });
		expect(repo.adjustWallet).not.toHaveBeenCalled();
	});
});

describe("luck on a cast", () => {
	const holding = { itemId: "mango_smoothie", name: "Mango Smoothie", emoji: "🥤", quantity: 1 };

	/** This roll lands on a Mackerel with no luck and on a Salmon at 20, so the drink is what changed the catch. */
	it("weighs the better catches up while a drink is working, and says how long it lasts", async () => {
		const plain = await gather(GUILD, ALICE, "fish", () => 0.745, NOW);
		repo.useLuck.mockResolvedValueOnce({ itemId: "mango_smoothie", luck: 20, left: 9 });
		const lucky = await gather(GUILD, ALICE, "fish", () => 0.745, NOW);

		expect(plain.caught.id).toBe("mackerel");
		expect(lucky.caught.id).toBe("salmon");
		expect(gatherText(lucky, 100)).toContain("Your Mango Smoothie added **20 luck**, 9 more to go.");
	});

	it("uses no drink when the wait is not over", async () => {
		repo.getOrCreateAccount.mockResolvedValueOnce(account({ lastFished: new Date(NOW - MINUTE) }));
		await expect(gather(GUILD, ALICE, "fish", () => 0.5, NOW)).rejects.toThrow(/14m/);
		expect(repo.useLuck).not.toHaveBeenCalled();
	});

	it("says a catch is new, a record, or finishes a set", async () => {
		const first = await gather(GUILD, ALICE, "fish", () => 0.5, NOW);
		expect(gatherText(first, 100)).toContain("New to your collection!");

		repo.logCatch.mockResolvedValueOnce({ sardine: { count: 3, best: 13 } });
		const bigger = await gather(GUILD, ALICE, "fish", () => 0.5, NOW);
		expect(gatherText(bigger, 100)).toContain("Your biggest Sardine yet: **16 cm**");

		repo.logCatch.mockResolvedValueOnce({ tin_can: { count: 1, best: 9 }, broken_antler: { count: 1, best: 9 } });
		const done = await gather(GUILD, ALICE, "fish", () => 0, NOW);
		expect(gatherText(done, 100)).toContain("finishes the **Junk collection**: **+2 luck**");
		expect(gatherText(done, 100)).toContain("The title **Bin Inspector** is yours.");
		expect([titleWonBy(first), titleWonBy(bigger), titleWonBy(done)]).toEqual([undefined, undefined, "bin_inspector"]);
	});

	it("drinks from the inventory, and says why when it cannot", async () => {
		repo.drinkLuck.mockResolvedValueOnce(true);
		expect((await useItem(GUILD, ALICE, "mango_smoothie", () => 0)).note).toContain("**+20 luck**");

		repo.drinkLuck.mockResolvedValue(false);
		await expect(useItem(GUILD, ALICE, "mango_smoothie", () => 0)).rejects.toThrow(/no Mango Smoothie left/);

		const working = { itemId: "golden_mango", luck: 40, left: 7 };
		repo.getOrCreateAccount.mockResolvedValue(account({ inventory: [holding], luckBoost: working }));
		await expect(useItem(GUILD, ALICE, "mango_smoothie", () => 0)).rejects.toThrow(/Golden Mango still has 7/);

		const plenty = { itemId: "mango_smoothie", luck: 20, left: 95 };
		repo.getOrCreateAccount.mockResolvedValue(account({ inventory: [holding], luckBoost: plenty }));
		await expect(useItem(GUILD, ALICE, "mango_smoothie", () => 0)).rejects.toThrow(/more than 100/);
	});
});

describe("Mango's Plantation", () => {
	const visit = (rolls: number[]) => finishScout(GUILD, ALICE, "plantation", new Date(NOW), () => rolls.shift() ?? 0);
	const KIND = { stash: 0.01, robbed: 0.1, haul: 0.9 };

	it("cannot be visited on a trip that did not offer it", async () => {
		repo.claimScout.mockResolvedValueOnce(false);
		await expect(visit([KIND.haul])).rejects.toThrow(/already been/);
		expect(repo.claimScout).toHaveBeenCalledWith(GUILD, ALICE, new Date(NOW), "plantation");
		expect(repo.adjustWallet).not.toHaveBeenCalled();
	});

	/** A big haul is the plantation's own number: no pet or prestige may multiply it. */
	it("pays a haul at the server's gather rate and nothing on top", async () => {
		jest.mocked(getTuning).mockResolvedValue({ paceRate: 100, gatherRate: 200 } as never);
		repo.getOrCreateAccount.mockResolvedValue(account({ prestige: 10 }));

		const result = await visit([KIND.haul, 0]);

		expect(result).toMatchObject({ coins: 5000, visit: { kind: "haul", amount: 5000 } });
		expect(repo.adjustWallet).toHaveBeenCalledWith(GUILD, ALICE, 5000, "plantation");
		expect(scoutText(result)).toContain("5,000");
	});

	it("moves what Mango takes into the stash, and never touches the bank", async () => {
		repo.getOrCreateAccount.mockResolvedValue(account({ wallet: 20_000, bank: 90_000 }));
		repo.takeWalletShare.mockResolvedValueOnce(3000);

		const result = await visit([KIND.robbed]);

		expect(repo.takeWalletShare).toHaveBeenCalledWith(GUILD, ALICE, 0.15, 5000);
		expect(result.visit?.amount).toBe(3000);
		expect(repo.takeCatches).not.toHaveBeenCalled();
		expect(repo.debitBank).not.toHaveBeenCalled();
		expect(scoutText(result)).toContain("Your bank is safe");
	});

	/** Banking every meso before a trip must not make the visit free. */
	it("takes catches when the wallet is nearly empty, up to what he may take in mesos", async () => {
		const bag = [
			{ itemId: "sardine", quantity: 5 },
			{ itemId: "tuna", quantity: 40 },
		];
		repo.getOrCreateAccount.mockResolvedValue(account({ wallet: 40, bank: 900_000, bag }));
		repo.takeCatches.mockResolvedValueOnce(true);

		const result = await visit([KIND.robbed]);

		expect(repo.takeCatches).toHaveBeenCalledWith(
			GUILD,
			ALICE,
			expect.objectContaining({ itemId: "tuna", quantity: 14 }),
			4900,
		);
		expect(repo.takeWalletShare).not.toHaveBeenCalled();
		expect(scoutText(result)).toContain("**14 Tuna** from your bag");
	});

	it("lets somebody with nothing go home with nothing taken", async () => {
		repo.takeWalletShare.mockResolvedValueOnce(0);
		expect(scoutText(await visit([KIND.robbed]))).toContain("biscuit");
	});

	it("pays the stash out of the stash, with a Golden Mango", async () => {
		stash.payFromStash.mockResolvedValueOnce(7500);
		const result = await visit([KIND.stash, 0]);

		expect(stash.payFromStash).toHaveBeenCalledWith(GUILD, ALICE, { share: 0.25, cap: 25_000, floor: 10_000 });
		expect(repo.adjustWallet).not.toHaveBeenCalled();
		expect(repo.addInventoryItem).toHaveBeenCalledWith(
			GUILD,
			ALICE,
			expect.objectContaining({ itemId: "golden_mango" }),
		);
		expect(scoutText(result)).toContain("Golden Mango");
		expect(result.titles).toEqual(["uninvited_guest", "stash_finder"]);
		expect(result.hidingPlace).toBeUndefined();
		expect(scoutText(result)).toContain("The title **Stash Finder** is yours.");
	});

	it("gives no title twice", async () => {
		stash.payFromStash.mockResolvedValueOnce(7500);
		const cosmetics = ["stash_finder", "uninvited_guest"];
		repo.getOrCreateAccount.mockResolvedValueOnce(account({ cosmetics }));
		const result = await visit([KIND.stash, 0]);
		expect(result.titles).toBeUndefined();
		expect(repo.grantCosmetic).not.toHaveBeenCalled();
		expect(scoutText(result)).not.toContain("Stash Finder");
	});

	it("gives the secret title for getting there at all, and for no other trip", async () => {
		for (const kind of [KIND.haul, KIND.robbed]) {
			repo.grantCosmetic.mockClear();
			repo.takeWalletShare.mockResolvedValueOnce(0);
			const result = await visit([kind]);
			expect(result.titles).toEqual(["uninvited_guest"]);
			expect(repo.grantCosmetic.mock.calls).toEqual([[GUILD, ALICE, "uninvited_guest"]]);
			expect(scoutText(result)).toContain("The title **Uninvited Guest** is yours.");
		}
		expect((await finishScout(GUILD, ALICE, "park", new Date(NOW), () => 0.5)).titles).toBeUndefined();
	});

	it("gives the stash's title on the 50th trip, wherever it goes, and only once", async () => {
		const trip = () => finishScout(GUILD, ALICE, "park", new Date(NOW), () => 0.5);
		for (const [scout, owned, wins] of [
			[48, [], false],
			[49, [], true],
			[70, [], true],
			[70, ["stash_finder"], false],
		] as const) {
			repo.grantCosmetic.mockClear();
			repo.getOrCreateAccount.mockResolvedValueOnce(account({ deeds: { scout }, cosmetics: [...owned] }));
			const result = await trip();
			expect(repo.grantCosmetic).toHaveBeenCalledTimes(wins ? 1 : 0);
			expect(result.titles).toEqual(wins ? ["stash_finder"] : undefined);
			expect(scoutText(result).includes("one of Mango's hiding places")).toBe(wins);
		}
	});

	it("pays a haul instead when the stash is nearly empty", async () => {
		stash.payFromStash.mockResolvedValueOnce(null);
		const result = await visit([KIND.stash, 0]);
		expect(result.visit).toMatchObject({ kind: "stash", amount: 2500, bareStash: true });
	});
});
