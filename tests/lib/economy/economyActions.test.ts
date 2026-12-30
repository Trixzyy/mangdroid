import { describeWithMongo } from "../../helpers/mongo";
import { ECONOMY, ECONOMY_COOLDOWNS, PETS } from "@config/constants";
import { fillSlot, findAccount, getOrCreateAccount } from "@database/repositories/economyRepository";
import { claimDaily } from "@lib/economy/economyActions.util";

/** What a first daily also pays, as the first of the first steps. */
const FIRST_STEP = 100;
const GUILD = "900000000000000001";
const ALICE = "100000000000000001";
const DAY = ECONOMY_COOLDOWNS.daily;
const START = Date.UTC(2026, 9, 1);

const wallet = async (): Promise<number> => (await findAccount(GUILD, ALICE))?.wallet ?? 0;
const reward = (streak: number): number => ECONOMY.dailyBase + streak * ECONOMY.dailyStreakBonus;

describeWithMongo("claimDaily", () => {
	it("pays the first claim and starts a streak", async () => {
		const before = (await getOrCreateAccount(GUILD, ALICE)).wallet;

		const result = await claimDaily(GUILD, ALICE, START);

		expect(result).toMatchObject({ claimed: true, streak: 1, reward: reward(1) });
		expect(await wallet()).toBe(before + reward(1) + FIRST_STEP);
	});

	/** A legendary pet's generous perk is the one thing that makes the daily bigger. */
	it("adds a generous pet's share and says so", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		const fed = new Date(START);
		await fillSlot(GUILD, ALICE, "pet", {
			petId: "phoenix",
			name: "Phoenix",
			type: "Phoenix",
			emoji: "🔥",
			happiness: 100,
			hunger: 100,
			purchasedAt: fed,
			lastFed: fed,
			lastWalked: fed,
		});

		const result = await claimDaily(GUILD, ALICE, START);

		expect(result.reward).toBe(Math.floor(reward(1) * (1 + PETS.generousShare)));
		expect(result.message).toContain("generous pet");
	});

	it("refuses a second claim the same day and pays nothing for it", async () => {
		await claimDaily(GUILD, ALICE, START);
		const after = await wallet();

		const again = await claimDaily(GUILD, ALICE, START + DAY - 1);

		expect(again.claimed).toBe(false);
		expect(again.message).toMatch(/already claimed/i);
		expect(await wallet()).toBe(after);
	});

	it("grows the streak a day later and starts again after a missed day", async () => {
		await claimDaily(GUILD, ALICE, START);

		expect(await claimDaily(GUILD, ALICE, START + DAY)).toMatchObject({ claimed: true, streak: 2 });
		expect(await claimDaily(GUILD, ALICE, START + DAY * 4)).toMatchObject({ claimed: true, streak: 1 });
	});

	it("stops the streak growing at its cap", async () => {
		let now = START;
		for (let day = 0; day < ECONOMY.dailyStreakCap + 2; day += 1) {
			await claimDaily(GUILD, ALICE, now);
			now += DAY;
		}

		expect(await claimDaily(GUILD, ALICE, now)).toMatchObject({ streak: ECONOMY.dailyStreakCap });
	});

	/** A double press on the balance panel's Daily button reads the same day twice; only one of them may be paid. */
	it("pays exactly one of several claims racing each other", async () => {
		const before = (await getOrCreateAccount(GUILD, ALICE)).wallet;

		const results = await Promise.all(Array.from({ length: 5 }, () => claimDaily(GUILD, ALICE, START)));

		expect(results.filter((result) => result.claimed)).toHaveLength(1);
		expect(await wallet()).toBe(before + reward(1) + FIRST_STEP);
	});
});
