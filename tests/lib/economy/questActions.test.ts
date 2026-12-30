import { setAccount } from "../../helpers/economyAccount";
import { describeWithMongo } from "../../helpers/mongo";
import { QUESTS } from "@config/constants";
import { UserFacingError } from "@core/errors";
import { findAccount, getOrCreateAccount } from "@database/repositories/economyRepository";
import { claimQuest, openQuests, progressNote, recordProgress, takePrestige } from "@lib/economy/questActions.util";

const GUILD = "900000000000000002";
const ALICE = "100000000000000002";
const NOW = Date.UTC(2026, 11, 8, 12);
const TOMORROW = Date.UTC(2026, 11, 9, 12);

/** Pins today's quests, so a test does not depend on what the seed happens to pick. */
async function questsAre(ids: string[]): Promise<void> {
	await getOrCreateAccount(GUILD, ALICE);
	await setAccount(GUILD, ALICE, {
		quests: { day: "2026-12-08", ids, progress: {}, claimed: [], bonus: false },
	});
}

describeWithMongo("quests", () => {
	/** Opening the quests screen used to open an account, starting wallet included. */
	it("shows somebody with no account the quests their first task will count towards, and stores nothing", async () => {
		const { account, granted } = await openQuests(GUILD, ALICE, NOW);
		expect(account.quests?.ids).toHaveLength(QUESTS.perDay);
		expect(granted).toEqual([]);
		expect(await findAccount(GUILD, ALICE)).toBeNull();

		await getOrCreateAccount(GUILD, ALICE);
		await recordProgress(GUILD, ALICE, "work", 1, NOW);
		expect((await findAccount(GUILD, ALICE))?.quests?.ids).toEqual(account.quests?.ids);
	});

	it("starts the day's quests on the first task and counts it towards them", async () => {
		await getOrCreateAccount(GUILD, ALICE);

		await recordProgress(GUILD, ALICE, "work", 1, NOW);
		const account = await findAccount(GUILD, ALICE);

		expect(account?.quests?.day).toBe("2026-12-08");
		expect(account?.quests?.ids).toHaveLength(QUESTS.perDay);
		expect(account?.quests?.progress.work).toBe(1);
		expect(account?.deeds?.work).toBe(1);
	});

	it("records nothing for somebody with no account", async () => {
		expect(await recordProgress(GUILD, "100000000000000099", "work", 1, NOW)).toMatchObject({ finished: [] });
		expect(await findAccount(GUILD, "100000000000000099")).toBeNull();
	});

	it("says a quest is done on the task that finishes it, and only then", async () => {
		await questsAre(["work_2", "scout_2", "daily"]);

		const first = await recordProgress(GUILD, ALICE, "work", 1, NOW);
		const second = await recordProgress(GUILD, ALICE, "work", 1, NOW);
		const third = await recordProgress(GUILD, ALICE, "work", 1, NOW);

		expect([first.finished, third.finished]).toEqual([[], []]);
		expect(second.finished.map((quest) => quest.id)).toEqual(["work_2"]);
		expect(progressNote(second)).toContain("Quest done for Captain Bisk: **Work 2 shifts**");
	});

	/** Two presses on Claim must pay once. */
	it("pays a finished quest once, and refuses one that is not finished", async () => {
		await questsAre(["work_2", "scout_2", "daily"]);
		await recordProgress(GUILD, ALICE, "work", 2, NOW);
		const before = (await findAccount(GUILD, ALICE))?.wallet ?? 0;

		await expect(claimQuest(GUILD, ALICE, "scout_2", NOW)).rejects.toThrow(UserFacingError);
		expect(await claimQuest(GUILD, ALICE, "work_2", NOW)).toMatchObject({ reward: 400, bonus: 0 });
		await expect(claimQuest(GUILD, ALICE, "work_2", NOW)).rejects.toThrow(UserFacingError);

		expect((await findAccount(GUILD, ALICE))?.wallet).toBe(before + 400);
	});

	it("pays the bonus with the last claim, and refuses yesterday's quest", async () => {
		await questsAre(["work_2", "scout_2", "daily"]);
		await recordProgress(GUILD, ALICE, "work", 2, NOW);
		await recordProgress(GUILD, ALICE, "scout", 2, NOW);
		await recordProgress(GUILD, ALICE, "daily", 1, NOW);

		await claimQuest(GUILD, ALICE, "work_2", NOW);
		await claimQuest(GUILD, ALICE, "scout_2", NOW);
		expect((await claimQuest(GUILD, ALICE, "daily", NOW)).bonus).toBe(QUESTS.allDoneBonus);

		await questsAre(["work_2", "scout_2", "daily"]);
		await recordProgress(GUILD, ALICE, "work", 2, NOW);
		await expect(claimQuest(GUILD, ALICE, "work_2", TOMORROW)).rejects.toThrow(UserFacingError);
	});

	it("adds a prestige to each quest and to the bonus, and says so when a quest is done", async () => {
		await questsAre(["work_2"]);
		await setAccount(GUILD, ALICE, { prestige: 3 });

		const news = await recordProgress(GUILD, ALICE, "work", 2, NOW);

		expect(progressNote(news)).toContain("Claim **460** mesos");
		expect(await claimQuest(GUILD, ALICE, "work_2", NOW)).toMatchObject({ reward: 460, bonus: 575 });
	});

	it("pays an achievement once, as soon as it is reached", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await setAccount(GUILD, ALICE, { worked: 1 });
		const before = (await findAccount(GUILD, ALICE))?.wallet ?? 0;

		const news = await recordProgress(GUILD, ALICE, "work", 1, NOW);
		const opened = await openQuests(GUILD, ALICE, NOW);

		expect(news.achievements.map((entry) => entry.id)).toEqual(["first_shift"]);
		expect(opened.granted).toEqual([]);
		// The first shift is also the second of the first steps, which pays 100.
		expect(opened.account.wallet).toBe(before + 250 + 100);
	});

	it("trades money and properties for prestige, once, and keeps the pet", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		const pet = { petId: "dragon", name: "Dragon", type: "Dragon", emoji: "🐉", happiness: 100, hunger: 100 };
		await setAccount(GUILD, ALICE, { wallet: 300_000, bank: 250_000, pet } as never);

		expect(await takePrestige(GUILD, ALICE, 0, NOW)).toBe(1);
		const after = await findAccount(GUILD, ALICE);

		expect(after).toMatchObject({ prestige: 1, bank: 0, house: null, businesses: [] });
		expect(after?.pet?.petId).toBe("dragon");
		expect(after?.achievements?.map((entry) => entry.id)).toContain("prestige_1");
		await expect(takePrestige(GUILD, ALICE, 0, NOW)).rejects.toThrow("already taken");
		await expect(takePrestige(GUILD, ALICE, 1, NOW)).rejects.toThrow("net worth");
	});
});
