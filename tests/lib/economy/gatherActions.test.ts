import { UserFacingError } from "@core/errors";
import { type EconomyAccount } from "@database/models/economy.schema";
import * as repository from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import {
	finishScout,
	gather,
	gatherText,
	scoutText,
	sellBag,
	sellStack,
	startScout,
	useTool,
} from "@lib/economy/gatherActions.util";

jest.mock("@database/repositories/economyRepository");
jest.mock("@database/repositories/tuningRepository");

const repo = jest.mocked(repository);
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
	repo.takeStack.mockResolvedValue(0);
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
		expect(repo.adjustWallet).toHaveBeenCalledWith(GUILD, ALICE, result.soldFor);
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
		expect(await useTool(GUILD, ALICE, "fishing_rod", () => 0.5)).toContain("You caught");
		await expect(useTool(GUILD, ALICE, "laptop", () => 0.5)).rejects.toThrow(/not something you can use/);
	});
});

describe("scouting", () => {
	it("claims the cooldown and remembers the offer", async () => {
		const start = await startScout(GUILD, ALICE, () => 0.2, NOW);

		expect(start.places).toHaveLength(3);
		expect(repo.offerScout).toHaveBeenCalledWith(GUILD, ALICE, new Date(NOW));
		expect(start.readyAt).toBe(NOW + 20 * MINUTE);
	});

	it("pays the trip and hands over what it found", async () => {
		const rolls = [0.5, 0.5, 0.005];
		const result = await finishScout(GUILD, ALICE, "park", new Date(NOW), () => rolls.shift() ?? 0);

		expect(result).toMatchObject({ find: "padlock" });
		expect(repo.adjustWallet).toHaveBeenCalledWith(GUILD, ALICE, result.coins);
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
		repo.takeStack.mockResolvedValueOnce(2).mockResolvedValueOnce(1);

		expect(await sellBag(GUILD, ALICE)).toEqual({ sold: 3, coins: 470 });
		expect(repo.adjustWallet).toHaveBeenCalledTimes(2);
	});

	/** A second press on Sell finds the stack gone and pays nothing. */
	it("pays nothing for a stack already sold or a kind it does not know", async () => {
		expect(await sellStack(GUILD, ALICE, "sardine")).toEqual({ sold: 0, coins: 0 });
		expect(await sellStack(GUILD, ALICE, "unknown")).toEqual({ sold: 0, coins: 0 });
		expect(repo.adjustWallet).not.toHaveBeenCalled();
	});
});
