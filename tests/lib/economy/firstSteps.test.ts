import { setAccount } from "../../helpers/economyAccount";
import { describeWithMongo } from "../../helpers/mongo";
import { Economy } from "@database/models/economy.schema";
import {
	closeAccount,
	findAccount,
	getOrCreateAccount,
	grantFirstStep,
} from "@database/repositories/economyRepository";
import { NO_JOB } from "@lib/economy/economy.constants";
import { dueSteps, FIRST_STEPS, nextStep, stepsNote } from "@lib/economy/firstSteps.util";
import { TOOLS } from "@lib/economy/gathering.util";
import { firstStepsNote, openQuests, recordProgress } from "@lib/economy/questActions.util";
import { findItem, findShopItem, JOBS } from "@lib/economy/shop.util";

const GUILD = "900000000000000002";
const ALICE = "100000000000000002";
const NEW = { lastDaily: null, worked: 0, job: NO_JOB, deeds: {}, bank: 0, firstSteps: [] };
const DONE = {
	lastDaily: new Date(0),
	worked: 10,
	job: "Programmer",
	deeds: { fish: 5, sell: 1, quest: 1 },
	bank: 1_000,
};
const ids = (steps: readonly { id: string }[]) => steps.map((step) => step.id);

describe("the first steps", () => {
	it("gives exactly 1,000 mesos in all, which is what was agreed", () => {
		const mesos = FIRST_STEPS.map((step) => ("mesos" in step.reward ? step.reward.mesos : 0));
		expect(mesos.reduce((sum, value) => sum + value, 0)).toBe(1_000);
		expect(FIRST_STEPS).toHaveLength(8);
	});

	it("finds nothing due on a new account, and everything on one that has done it all", () => {
		expect(dueSteps(NEW)).toEqual([]);
		expect(ids(dueSteps(DONE))).toEqual(ids(FIRST_STEPS));
		expect(ids(dueSteps({ ...DONE, firstSteps: ["daily", "bank"] }))).not.toContain("bank");
	});

	it("wants a job that asks for something before the last step, not just ten shifts", () => {
		const easy = JOBS.find((job) => job.requirements.length === 0 && job.shifts === undefined && job.retired !== true)!;
		expect(ids(dueSteps({ ...DONE, job: easy.name }))).not.toContain("career");
		expect(ids(dueSteps({ ...DONE, worked: 9 }))).not.toContain("career");
	});

	it("points at the first step left, even when a later one is done", () => {
		expect(nextStep(undefined)?.id).toBe("daily");
		expect(nextStep(["daily", "bank"])?.id).toBe("shift");
		expect(nextStep(ids(FIRST_STEPS))).toBeUndefined();
	});

	it("says what came of a step and what is next, and nothing when there was none", () => {
		expect(stepsNote([], FIRST_STEPS[0], 100)).toEqual([]);
		expect(stepsNote([FIRST_STEPS[0]!], FIRST_STEPS[1], 100).join("\n")).toMatch(
			/Claim your daily.*\n.*Next: Work a shift/,
		);
		expect(stepsNote([FIRST_STEPS[7]!], undefined, 100).join("\n")).toContain("last of your first steps");
	});

	it("keeps the starter rod out of the shop, and wears a bought rod first", () => {
		expect(findShopItem("starter_rod")).toBeUndefined();
		expect(findItem("starter_rod")?.name).toBe("Starter Rod");
		expect(ids(TOOLS.filter((tool) => tool.activity === "fish").map((tool) => ({ id: tool.itemId }))).at(-1)).toBe(
			"starter_rod",
		);
	});
});

describeWithMongo("paying the first steps", () => {
	const account = async () => (await findAccount(GUILD, ALICE))!;

	it("pays a step with the task that reaches it, once", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await setAccount(GUILD, ALICE, { worked: 1, achievements: [{ id: "first_shift", at: new Date(0) }] });
		const { wallet } = await account();

		expect(ids((await recordProgress(GUILD, ALICE, "work", 1)).steps)).toEqual(["shift"]);
		expect((await recordProgress(GUILD, ALICE, "work", 1)).steps).toEqual([]);
		expect((await account()).wallet).toBe(wallet + 100);
	});

	it("pays somebody from before the steps for all they have done, the first time they open their quests", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await setAccount(GUILD, ALICE, { ...DONE, achievements: [{ id: "first_shift", at: new Date(0) }] });
		const before = await account();

		expect((await openQuests(GUILD, ALICE)).steps).toContain("8 first steps");
		const after = await account();
		expect(after.wallet).toBeGreaterThanOrEqual(before.wallet + 1_000);
		expect(after.bait).toBe(3);
		expect(after.inventory.map((entry) => [entry.itemId, entry.quantity])).toEqual([
			["starter_rod", 1],
			["padlock", 1],
		]);
		expect((await openQuests(GUILD, ALICE)).steps).toBe("");
	});

	it("pays one step once when two commands reach it together, and stacks what is held already", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		const padlock = { itemId: "padlock", name: "Padlock", emoji: "🔒" };
		await setAccount(GUILD, ALICE, { inventory: [{ ...padlock, quantity: 1, purchasedAt: new Date() }] });

		const paid = await Promise.all(
			Array.from({ length: 5 }, () => grantFirstStep(GUILD, ALICE, "quest", { item: padlock })),
		);
		expect(paid.filter(Boolean)).toHaveLength(1);
		expect((await account()).inventory).toMatchObject([{ itemId: "padlock", quantity: 2 }]);
	});

	it("does not start again when an account is closed and opened", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		await setAccount(GUILD, ALICE, { bank: 1_000 });
		expect(await firstStepsNote(GUILD, ALICE)).toContain("in the bank");
		await closeAccount(await account());
		expect(await Economy.exists({ guildId: GUILD, userId: ALICE })).toBeNull();

		await getOrCreateAccount(GUILD, ALICE);
		await setAccount(GUILD, ALICE, { bank: 1_000 });
		expect(await firstStepsNote(GUILD, ALICE)).toBe("");
	});
});
