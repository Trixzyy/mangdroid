import { describeWithMongo } from "../../helpers/mongo";
import { GOAL } from "@config/constants";
import { Economy } from "@database/models/economy.schema";
import { findAccount, getOrCreateAccount } from "@database/repositories/economyRepository";
import { announceGoal, claimGoal, countTrip, readGoal } from "@lib/economy/goalActions.util";
import { recordProgress } from "@lib/economy/questActions.util";
import { createMockChannel, createMockClient } from "@tests/helpers/mocks";

const GUILD = "111111111111111111";
const ALICE = "222222222222222222";
const BOB = "333333333333333333";
const MONDAY = Date.parse("2026-12-21T12:00:00Z");
const NEXT_MONDAY = Date.parse("2026-12-28T12:00:00Z");

async function trips(userId: string, count: number, now = MONDAY): Promise<(number | null)[]> {
	const reached: (number | null)[] = [];
	for (let trip = 0; trip < count; trip += 1) reached.push(await countTrip(GUILD, userId, now));
	return reached;
}

describeWithMongo("the weekly goal, played through", () => {
	beforeEach(async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await getOrCreateAccount(GUILD, BOB);
	});

	it("says it is reached once, pays whoever did their part once, and asks for more next week", async () => {
		await trips(BOB, GOAL.minTrips - 1);
		await expect(claimGoal(GUILD, ALICE, "2026-12-21", MONDAY)).rejects.toThrow(/not reached/);
		const reached = await trips(ALICE, GOAL.minTarget);
		expect(reached.filter((target) => target !== null)).toEqual([GOAL.minTarget]);

		const before = (await findAccount(GUILD, ALICE))!.wallet;
		const claims = await Promise.allSettled([
			claimGoal(GUILD, ALICE, "2026-12-21", NEXT_MONDAY),
			claimGoal(GUILD, ALICE, "2026-12-21", NEXT_MONDAY),
		]);
		expect(claims.filter((result) => result.status === "fulfilled")).toHaveLength(1);
		expect((await findAccount(GUILD, ALICE))!.wallet).toBe(before + GOAL.reward);
		await expect(claimGoal(GUILD, BOB, "2026-12-21", MONDAY)).rejects.toThrow(/fewer than 10 trips/);

		const status = await readGoal(GUILD, (await findAccount(GUILD, ALICE))!, NEXT_MONDAY);
		expect(status.current).toMatchObject({ week: "2026-12-28", trips: 0, target: 120, mine: 0 });
		expect(status.last).toMatchObject({ week: "2026-12-21", paid: true });
	});

	it("names the title with the first share only", async () => {
		await trips(ALICE, GOAL.minTarget);
		expect(await claimGoal(GUILD, ALICE, "2026-12-21", MONDAY)).toEqual({ reward: GOAL.reward, title: "team_player" });
		await Economy.updateOne({ guildId: GUILD, userId: ALICE }, { $set: { "goal.paid": false } });
		expect(await claimGoal(GUILD, ALICE, "2026-12-21", MONDAY)).toEqual({ reward: GOAL.reward });
		expect((await findAccount(GUILD, ALICE))?.cosmetics).toEqual(["team_player"]);
	});

	it("is too late to claim two weeks on", async () => {
		await trips(ALICE, GOAL.minTarget);
		await expect(claimGoal(GUILD, ALICE, "2026-12-21", NEXT_MONDAY + 7 * 86_400_000)).rejects.toThrow(/too old/);
	});

	it("counts fishing, hunting and scouting, and nothing else", async () => {
		for (const deed of ["fish", "hunt", "scout", "work", "sell"] as const) {
			await recordProgress(GUILD, ALICE, deed, 1, MONDAY);
		}
		const { current } = await readGoal(GUILD, (await findAccount(GUILD, ALICE))!, MONDAY);
		expect(current).toMatchObject({ trips: 3, mine: 3 });
	});
});

it("tells the channel only when a trip reached the goal", async () => {
	const channel = createMockChannel();
	await announceGoal(createMockClient(), channel, undefined);
	expect(channel.send).not.toHaveBeenCalled();
	await announceGoal(createMockClient(), channel, 500);
	expect(channel.send).toHaveBeenCalledWith(
		expect.objectContaining({
			content: expect.stringContaining("**500** trips") as string,
			allowedMentions: { parse: [] },
		}),
	);
});
