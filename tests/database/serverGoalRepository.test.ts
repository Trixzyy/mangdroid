import { setAccount } from "../helpers/economyAccount";
import { describeWithMongo } from "../helpers/mongo";
import {
	buyCosmetic,
	claimGoalShare,
	closeAccount,
	countOwnTrip,
	findAccount,
	getOrCreateAccount,
	wearCosmetic,
} from "@database/repositories/economyRepository";
import { purgeGuild } from "@database/repositories/guildRepository";
import { countServerTrip, getGoal } from "@database/repositories/serverGoalRepository";

const GUILD = "111111111111111111";
const ALICE = "222222222222222222";
const WEEK = "2026-12-21";
const NEXT = "2026-12-28";

const wallet = async (): Promise<number> => (await findAccount(GUILD, ALICE))?.wallet ?? 0;
const claim = (week: string): Promise<boolean> => claimGoalShare(GUILD, ALICE, week, 2, 1_500, "team_player");

describeWithMongo("the weekly server goal", () => {
	it("counts every trip once, however many land together, and lets exactly one reach the target", async () => {
		const counts = await Promise.all(
			Array.from({ length: 20 }, () => countServerTrip(GUILD, WEEK, () => Promise.resolve(10))),
		);

		expect((await getGoal(GUILD, WEEK))?.trips).toBe(20);
		expect(counts.filter((goal) => goal.trips === goal.target)).toHaveLength(1);
	});

	it("keeps servers and weeks apart, and forgets a server that is left", async () => {
		await countServerTrip(GUILD, WEEK, () => Promise.resolve(10));
		await countServerTrip("999999999999999999", WEEK, () => Promise.resolve(10));

		expect(await getGoal(GUILD, NEXT)).toBeNull();
		await purgeGuild(GUILD);
		expect(await getGoal(GUILD, WEEK)).toBeNull();
		expect((await getGoal("999999999999999999", WEEK))?.trips).toBe(1);
	});

	it("counts a member's own trips and keeps last week's when a new week begins", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await Promise.all([1, 2, 3].map(() => countOwnTrip(GUILD, ALICE, WEEK)));
		await countOwnTrip(GUILD, ALICE, NEXT);

		const account = await findAccount(GUILD, ALICE);
		expect(account?.lastGoal).toMatchObject({ week: WEEK, trips: 3, paid: false });
		expect(account?.goal).toMatchObject({ week: NEXT, trips: 1, paid: false });
	});

	it("pays a share once for two presses at once, this week or the week after", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		expect(await claim(WEEK)).toBe(false);
		await countOwnTrip(GUILD, ALICE, WEEK);
		expect(await claim(WEEK)).toBe(false);
		await countOwnTrip(GUILD, ALICE, WEEK);
		await countOwnTrip(GUILD, ALICE, NEXT);
		const before = await wallet();

		const claims = await Promise.all([claim(WEEK), claim(WEEK), claim(WEEK)]);

		expect(claims.filter(Boolean)).toHaveLength(1);
		expect(await wallet()).toBe(before + 1_500);
		expect((await findAccount(GUILD, ALICE))?.cosmetics).toEqual(["team_player"]);
	});

	/** Closing the account and opening it again must not make a paid share payable again. */
	it("remembers a paid share through closing the account", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await countOwnTrip(GUILD, ALICE, WEEK);
		await countOwnTrip(GUILD, ALICE, WEEK);
		expect(await claim(WEEK)).toBe(true);

		const account = await findAccount(GUILD, ALICE);
		expect(await closeAccount(account!)).toBe(true);
		await getOrCreateAccount(GUILD, ALICE);

		expect(await claim(WEEK)).toBe(false);
	});
});

describeWithMongo("titles and styles", () => {
	it("are paid for once however often Buy is pressed, and put on at once", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await setAccount(GUILD, ALICE, { wallet: 10_000 });
		const buy = (): Promise<boolean> => buyCosmetic(GUILD, ALICE, { id: "fruit_picker", slot: "title" }, 2_500);

		expect((await Promise.all([buy(), buy(), buy()])).filter(Boolean)).toHaveLength(1);

		const account = await findAccount(GUILD, ALICE);
		expect(account).toMatchObject({ wallet: 7_500, cosmetics: ["fruit_picker"], title: "fruit_picker" });
	});

	it("are refused to somebody who cannot pay, and come off again", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await setAccount(GUILD, ALICE, { wallet: 100 });
		expect(await buyCosmetic(GUILD, ALICE, { id: "leaf", slot: "style" }, 5_000)).toBe(false);
		expect(await wallet()).toBe(100);

		await wearCosmetic(GUILD, ALICE, "style", "leaf");
		await wearCosmetic(GUILD, ALICE, "style", null);
		expect((await findAccount(GUILD, ALICE))?.style).toBeNull();
	});
});
