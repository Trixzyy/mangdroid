import { type APIEmbed, type EmbedBuilder } from "discord.js";
import { setAccount } from "../../helpers/economyAccount";
import { describeWithMongo } from "../../helpers/mongo";
import { DAY_MS, ECONOMY } from "@config/constants";
import { findAccount, getOrCreateAccount } from "@database/repositories/economyRepository";
import { getTuning } from "@database/repositories/tuningRepository";
import { ROBBERY_SCENES, type RobberyStyle } from "@lib/economy/robbery.util";
import {
	openRobbery,
	robberyChoice,
	type RobberyMessage,
	robMember,
	takeRevenge,
} from "@lib/economy/robberyActions.util";
import type * as Shared from "@testify/shared";
import { buttonsOf } from "@tests/helpers/containers";
import { createMockUser } from "@tests/helpers/mocks";

jest.mock("@database/repositories/tuningRepository", () => {
	const { DEFAULT_TUNING } = jest.requireActual<typeof Shared>("@testify/shared");
	return { getTuning: jest.fn(() => Promise.resolve(DEFAULT_TUNING)) };
});

const GUILD = "900000000000000007";
const robber = createMockUser({ id: "100000000000000001", username: "ann", displayName: "Ann" });
const target = createMockUser({ id: "300000000000000003", username: "bob", displayName: "Bob" });
const NOW = Date.UTC(2026, 11, 30, 12);

async function fund(id: string, wallet: number, bank = 0): Promise<void> {
	await getOrCreateAccount(GUILD, id);
	await setAccount(GUILD, id, { wallet, bank });
}

const purses = async (id: string): Promise<[number, number]> => {
	const account = await findAccount(GUILD, id);
	return [account?.wallet ?? 0, account?.bank ?? 0];
};

/** Robs the target with the scene decided, so only the moving of money is under test. */
function rob(scene: string, amount: number, style: RobberyStyle = "normal", now = NOW): Promise<RobberyMessage> {
	const rule = ROBBERY_SCENES.find((found) => found.scene === scene)!;
	return robMember({ guildId: GUILD, robber, target }, style, now, () => ({
		rule,
		amount,
		line: "{target}: {amount}.",
	}));
}

const shown = (message: RobberyMessage): APIEmbed => (message.embeds[0] as EmbedBuilder).toJSON();

/** The stolen amount and the try's ID, as the button on the message carries them. */
function revengeOf(message: RobberyMessage): { stolen: number; id: string; owner: string | undefined } {
	const { components } = (
		message.components![0] as unknown as { toJSON(): { components: { custom_id: string }[] } }
	).toJSON();
	const [, action, , stolen, id, owner] = components[0]!.custom_id.split(":");
	expect(action).toBe("back");
	return { stolen: Number(stolen), id: id!, owner };
}

const answer = (id: string, stolen: number, roll = 0, now = NOW): Promise<RobberyMessage> =>
	takeRevenge({ guildId: GUILD, victim: target, robber, stolen, id }, now, () => roll);

describe("choosing how to rob somebody", () => {
	it("offers the three ways to the robber alone, and going big only with the stake in hand", () => {
		const ids = (wallet: number) =>
			buttonsOf({ components: robberyChoice(robber.id, target, wallet).components } as never);
		expect(JSON.stringify(robberyChoice(robber.id, target, 5000))).toContain("55%");
		expect(ids(5000).map((entry) => entry.custom_id)).toEqual(
			["quick", "normal", "big"].map((style) => `rob:${style}:${target.id}:${robber.id}`),
		);
		expect(ids(ECONOMY.robBigStake).map((entry) => entry.disabled)).toEqual([false, false, false]);
		expect(ids(ECONOMY.robBigStake - 1).map((entry) => entry.disabled)).toEqual([false, false, true]);
	});
});

describeWithMongo("a robbery", () => {
	beforeEach(async () => {
		await fund(robber.id, 2_000);
		await fund(target.id, 10_000);
	});

	it("refuses a switched-off server, oneself, an empty wallet and a second try too soon", async () => {
		const open = (who = target) => openRobbery({ guildId: GUILD, robber, target: who }, NOW);
		jest.mocked(getTuning).mockResolvedValueOnce({ robbing: false } as never);
		await expect(open()).rejects.toThrow(/switched off/);
		await expect(open(robber)).rejects.toThrow();
		await expect(open()).resolves.toBeDefined();

		await rob("slipped", 0);
		await expect(open()).rejects.toThrow("Lay low");
		await expect(rob("clean", 100)).rejects.toThrow("Lay low");

		await fund(target.id, ECONOMY.robMinTargetWallet - 1);
		await expect(openRobbery({ guildId: GUILD, robber, target }, NOW + DAY_MS)).rejects.toThrow("worth robbing");
	});

	/** The button was live when it was drawn; the wallet may have been spent since. */
	it("refuses to go big without the stake, and keeps the hour's try", async () => {
		await fund(robber.id, ECONOMY.robBigStake - 1);
		await expect(rob("jackpot", 5000, "big")).rejects.toThrow("needs");
		expect((await findAccount(GUILD, robber.id))?.lastRobbed).toBeNull();
	});

	it("leads with what was taken, and pings only whoever was robbed", async () => {
		const message = await rob("clean", 1_000);

		expect(shown(message).description?.split("\n").slice(0, 4)).toEqual([
			"## 💰 You robbed Bob",
			"**+🪙 1,000 mesos**",
			"",
			"**Bob**: 1,000 mesos.",
		]);
		expect(message.content).toContain("you were robbed");
		expect(message.allowedMentions).toEqual({ users: [target.id] });
		expect(revengeOf(message)).toMatchObject({ stolen: 1_000, owner: target.id });
		expect(await purses(robber.id)).toEqual([3_000, 0]);
		expect(await purses(target.id)).toEqual([9_000, 0]);
	});

	it("suggests a bounty only on a robber rich enough to have one", async () => {
		expect((await rob("clean", 1_000)).content).not.toContain("/bounty place");
		await fund(robber.id, 0, 90_000);
		expect((await rob("clean", 1_000, "normal", NOW + DAY_MS)).content).toContain("/bounty place");
	});

	it("hands a fought-back fine to the target, and a police fine to nobody", async () => {
		const fought = await rob("fought", 100);
		expect(shown(fought).description).toContain("\n**−100 mesos to Bob**\n");
		expect(fought.components).toBeUndefined();
		expect(await purses(target.id)).toEqual([10_100, 0]);

		await rob("caught", 100, "normal", NOW + DAY_MS);
		expect(await purses(target.id)).toEqual([10_100, 0]);
		expect(await purses(robber.id)).toEqual([1_800, 0]);
	});

	it("robs once when both presses land together", async () => {
		const tries = await Promise.allSettled([rob("clean", 1_000), rob("clean", 1_000)]);
		expect(tries.filter((entry) => entry.status === "fulfilled")).toHaveLength(1);
		expect(await purses(robber.id)).toEqual([3_000, 0]);
	});

	it("breaks a padlock instead of taking anything", async () => {
		const padlock = { itemId: "padlock", name: "Padlock", emoji: "🔒", quantity: 1, purchasedAt: new Date(NOW) };
		await setAccount(GUILD, target.id, { inventory: [padlock] });

		expect(shown(await rob("jackpot", 5_000)).description).toMatch(/^## \S+ Bob's padlock held\n/);
		expect(await purses(target.id)).toEqual([10_000, 0]);
		expect((await findAccount(GUILD, target.id))?.inventory).toEqual([]);
	});

	describe("getting it back", () => {
		it("takes back exactly what was stolen, once, even with many presses at the same moment", async () => {
			const { stolen, id } = revengeOf(await rob("clean", 1_000));
			const tries = await Promise.allSettled(Array.from({ length: 10 }, () => answer(id, stolen)));

			expect(tries.filter((entry) => entry.status === "fulfilled")).toHaveLength(1);
			expect(await purses(target.id)).toEqual([10_000, 0]);
			expect(await purses(robber.id)).toEqual([2_000, 0]);
		});

		/** Banking the loot at once would otherwise end every revenge before it began. */
		it("reaches loot that was put in the bank, and arrives in the wallet", async () => {
			const { stolen, id } = revengeOf(await rob("clean", 1_000));
			await fund(robber.id, 0, 3_000);
			const won = await answer(id, stolen);

			expect(await purses(robber.id)).toEqual([0, 2_000]);
			expect(await purses(target.id)).toEqual([10_000, 0]);
			// It is drawn over the robbery, whose ping and button must go.
			expect(won).toMatchObject({ content: "", components: [], allowedMentions: { parse: [] } });
		});

		it("costs nothing when it fails, and is then used up", async () => {
			const { stolen, id } = revengeOf(await rob("clean", 1_000));
			expect(shown(await answer(id, stolen, ECONOMY.revengeChance)).description).toContain("Ann got away with it");
			expect(await purses(target.id)).toEqual([9_000, 0]);
			await expect(answer(id, stolen)).rejects.toThrow("already tried");
		});

		it("ends after a day, and stays open while the robber has nothing", async () => {
			const { stolen, id } = revengeOf(await rob("clean", 1_000));
			await expect(answer(id, stolen, 0, NOW + ECONOMY.revengeMs)).rejects.toThrow("too long ago");

			await fund(robber.id, 0);
			await expect(answer(id, stolen)).rejects.toThrow("nothing left");
			await fund(robber.id, 400);
			expect(shown(await answer(id, stolen)).description).toContain("what they had left");
			expect(await purses(target.id)).toEqual([9_400, 0]);
		});

		it("can answer two robberies, each on its own", async () => {
			const first = revengeOf(await rob("clean", 1_000));
			const second = revengeOf(await rob("clean", 500, "normal", NOW + DAY_MS / 2));
			await answer(second.id, second.stolen, 0, NOW + DAY_MS / 2);
			await answer(first.id, first.stolen, 0, NOW + DAY_MS / 2);
			expect(await purses(target.id)).toEqual([10_000, 0]);
		});
	});
});
