import { setAccount } from "../../helpers/economyAccount";
import { describeWithMongo } from "../../helpers/mongo";
import { CAREERS } from "@config/constants";
import { parseCustomId } from "@core/button";
import { findAccount, getOrCreateAccount, takeJob } from "@database/repositories/economyRepository";
import { answerTask, offerTask, taskRow, taskSection, withOutcome } from "@lib/economy/careerActions.util";
import {
	CAREER_TITLES,
	careerTitleAt,
	COMPLAINTS,
	FAULTS,
	jobFreeAt,
	type MadeTask,
	makeTask,
	outcomeOf,
	ROADS,
	TRACKS,
} from "@lib/economy/careers.util";
import { findCosmetic, ownsCosmetic } from "@lib/economy/cosmetics.util";
import { JOBS } from "@lib/economy/shop.util";
import { entriesFor } from "@lib/economy/shopEntries.util";
import { balancesOf } from "@lib/economy/shopScreen.util";

const GUILD = "900000000000000002";
const ALICE = "100000000000000002";
const NOW = Date.UTC(2026, 11, 8, 12);
const DAY = 24 * 3_600_000;

/** A small seeded source, so a failure is the same failure next time. */
function seeded(seed: number): () => number {
	let state = seed;
	return () => {
		state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
		return state / 4_294_967_296;
	};
}

function many(jobId: string, experience: number, count = 1_500): MadeTask[] {
	const roll = seeded(7);
	return Array.from({ length: count }, () => makeTask(jobId, experience, roll)).filter((task) => task !== null);
}

/** Works the answer out from the question alone, the way somebody at the keyboard would. */
function solve({ kind, question, options }: MadeTask): number {
	const numbers = [...question.matchAll(/\d+/g)].map(Number);
	switch (kind) {
		case "road":
		case "patrol":
			return -1;
		case "tracks":
			return options.indexOf(TRACKS.find((entry) => question.includes(entry.says))?.animal ?? "");
		case "fault":
			return options.indexOf(FAULTS.find((entry) => question.includes(entry.says))?.part ?? "");
		case "van":
			return options.findIndex(
				(option) => [...option.matchAll(/\d+/g)].reduce((sum, match) => sum + Number(match[0]), 0) === numbers[0],
			);
		case "output": {
			const [start = 0, , rounds = 0, each = 0] = numbers;
			return options.indexOf(String(start + each * rounds));
		}
		case "course":
			return options.indexOf(String(numbers.reduce((product, value) => product * value, 1)));
		case "remedy": {
			const right = COMPLAINTS.find((entry) => question.includes(entry.says))?.remedy;
			return options.indexOf(right ?? "");
		}
		case "bug": {
			const [first = "", second = "", third = ""] = [...question.matchAll(/^\/\/ \d\. (.*)\n(.*)$/gm)].map((match) =>
				(match[1] ?? "")
					.replace(/start with (\d+)/, "= $1")
					.replace(/(\d+) times as many/, "*= $1")
					.replace(/take (\d+) away/, "-= $1") === (match[2] ?? "").replace(/^(let )?\w+ /, "").replace(";", "")
					? "good"
					: "bad",
			);
			return [first, second, third].indexOf("bad");
		}
	}
}

describe("a shift's task", () => {
	it.each(["programmer", "doctor", "delivery_driver"])(
		"has one right answer for a %s, and it is the one stored",
		(job) => {
			for (const task of many(job, 30)) {
				expect(task.options).toHaveLength(3);
				expect(new Set(task.options).size).toBe(3);
				expect(solve(task)).toBe(task.answer);
				for (const option of task.options) expect(option.length).toBeLessThanOrEqual(80);
			}
		},
	);

	it.each(["programmer", "doctor"])("puts a %s's right answer in each place about as often", (job) => {
		const tasks = many(job, 30, 6_000);
		for (const place of [0, 1, 2]) {
			const share = tasks.filter((task) => task.answer === place).length / tasks.length;
			expect(Math.abs(share - 1 / 3)).toBeLessThan(0.03);
		}
	});

	it.each([
		["ranger", "tracks"],
		["mechanic", "fault"],
	])("gives a %s of 25 shifts one right answer, in each place about as often", (job, kind) => {
		const tasks = many(job, 30, 8_000).filter((task) => task.kind === kind);
		for (const task of tasks) expect(solve(task)).toBe(task.answer);
		for (const place of [0, 1, 2]) {
			const share = tasks.filter((task) => task.answer === place).length / tasks.length;
			expect(Math.abs(share - 1 / 3)).toBeLessThan(0.03);
		}
	});

	it("asks a new Mechanic nothing, since the shift brings a kit anyway", () => {
		expect(makeTask("mechanic", 24, () => 0)).toBeNull();
	});

	/** The river comes to about 425 mesos and the forest to about 370, and no shift is worth more than that. */
	it("sends a Ranger home with what was agreed, from either side", () => {
		const roll = seeded(3);
		const worth = (kind: "patrol" | "tracks", choice: number): number => {
			const rounds = 20_000;
			let sum = 0;
			for (let round = 0; round < rounds; round += 1) {
				const { catches = [] } = outcomeOf({ kind, answer: 1, pay: 1250 }, choice, roll);
				sum += catches.reduce((total, caught) => total + caught.price, 0);
			}
			return sum / rounds;
		};
		expect(outcomeOf({ kind: "patrol", answer: -1, pay: 1250 }, 0, () => 0.5).catches).toHaveLength(2);
		expect(outcomeOf({ kind: "patrol", answer: -1, pay: 1250 }, 1, () => 0.5).catches).toHaveLength(1);
		expect(Math.abs(worth("patrol", 0) - 425)).toBeLessThan(15);
		expect(Math.abs(worth("patrol", 1) - 370)).toBeLessThan(15);
		expect(worth("tracks", 1)).toBeLessThan(400);
		expect(worth("tracks", 0)).toBeLessThan(230);
	});

	it("brings the second kind in at 25 shifts, and none for odd jobs or a retired one", () => {
		expect(new Set(many("doctor", 24).map((task) => task.kind))).toEqual(new Set(["remedy"]));
		expect(new Set(many("doctor", 25).map((task) => task.kind))).toEqual(new Set(["remedy", "course"]));
		expect(makeTask("cashier", 100, () => 0)).toBeNull();
	});

	it("adds what was agreed, and nothing for a wrong answer", () => {
		const of = (kind: "road" | "bug" | "remedy", choice: number, roll = 0, pay = 400) =>
			outcomeOf({ kind, answer: 1, pay }, choice, () => roll);
		expect(of("road", 0)).toEqual({ mesos: 60, bait: 0, right: true });
		expect([of("road", 1, 0.49).mesos, of("road", 1, 0.5).mesos]).toEqual([160, 0]);
		expect(of("road", 2)).toEqual({ mesos: 0, bait: 2, right: true });
		expect([of("bug", 1, 0, 800).mesos, of("bug", 0, 0, 800).mesos]).toEqual([600, 0]);
		expect(of("remedy", 1, 0, 1_500).mesos).toBe(150);
	});

	/** Anybody can read a custom id, so it must not tell a right button from a wrong one. */
	it("never puts the answer in a button", () => {
		const row = taskRow({ id: "abc", options: ["4", "5", "6"] }, ALICE).toJSON();
		const args = row.components.map((entry) => parseCustomId((entry as { custom_id: string }).custom_id).args);
		expect(args).toEqual(["0", "1", "2"].map((index) => ["abc", index, ALICE]));
	});
});

describe("the shift's one card", () => {
	const until = new Date(NOW);

	it("puts the outcome where the question was, and keeps what the shift paid", () => {
		const paid = "You earned **400 mesos**.\n\nNext shift soon";
		const shift = `${paid}\n\n${taskSection({ question: "Which way?\n-# The road is safe.", until })}`;
		const after = withOutcome(shift, "The main road, no surprises.");

		expect(after.startsWith(`${paid}\n\n### `)).toBe(true);
		expect(after.endsWith("The main road, no surprises.")).toBe(true);
		expect(after).not.toContain("Which way?");
		expect(after).not.toContain("Extra pay");
	});
});

describe("a profession", () => {
	it("gives its titles at 10, 25 and 50 shifts, and the shop shows only the ones earned", () => {
		for (const [jobId, titles] of Object.entries(CAREER_TITLES)) {
			expect(titles.map((title) => title.at)).toEqual([10, 25, 50]);
			for (const { at, id } of titles) {
				expect(careerTitleAt(jobId, at)).toBe(id);
				const title = findCosmetic(id, "title")!;
				expect(ownsCosmetic({ careers: { [jobId]: at } }, title)).toBe(true);
				expect(ownsCosmetic({ careers: { [jobId]: at - 1 } }, title)).toBe(false);
			}
		}
		expect(careerTitleAt("doctor", 11)).toBeUndefined();
	});

	it("says in the shop when another job can be taken, and what this one leads to", () => {
		const account = {
			house: null,
			businesses: [],
			inventory: [],
			pet: null,
			job: "Delivery Driver",
			worked: 12,
			jobLevel: 1,
			wallet: 0,
			bank: 0,
		};
		const doctor = JOBS.find((job) => job.id === "doctor")!;
		const waiting = balancesOf(
			{
				...account,
				inventory: [{ itemId: "laptop", quantity: 1 }],
				jobChangedAt: new Date(NOW - 1_000),
				careers: { doctor: 11 },
			} as never,
			[],
			100,
			NOW,
		);
		const entry = entriesFor({ section: "jobs" }, waiting).find((one) => one.id === doctor.id)!;
		expect(entry.blocked).toContain("You took a job today");
		expect(JSON.stringify(entry.facts)).toContain("Second Opinion at 25");
		const titles = entriesFor({ section: "titles" }, waiting).map((one) => one.id);
		expect(titles).toContain("bedside_manner");
		expect(titles).not.toContain("second_opinion");
	});

	it("frees a day after the last change, and at once for somebody who never took one", () => {
		expect(jobFreeAt(null, NOW)).toBeNull();
		expect(jobFreeAt(new Date(NOW - DAY), NOW)).toBeNull();
		expect(jobFreeAt(new Date(NOW - DAY + 1), NOW)).toBe(NOW + 1);
	});
});

describeWithMongo("working in a profession", () => {
	const account = async () => (await findAccount(GUILD, ALICE))!;
	const shift = { jobId: "programmer", experience: 1, pay: 800 };

	it("pays a right answer once, however often it is pressed", async () => {
		const { wallet } = await getOrCreateAccount(GUILD, ALICE);
		const task = (await offerTask(GUILD, ALICE, shift, () => 0.1, NOW))!;
		const pressed = await Promise.allSettled(
			Array.from({ length: 4 }, () => answerTask(GUILD, ALICE, task.id, task.answer, () => 0, NOW + 1)),
		);
		expect(pressed.filter((entry) => entry.status === "fulfilled")).toHaveLength(1);
		expect((await account()).wallet).toBe(wallet + 600);
		expect((await account()).task).toBeNull();
	});

	it("pays nothing for a wrong answer and says the right one, with no second try", async () => {
		const { wallet } = await getOrCreateAccount(GUILD, ALICE);
		const task = (await offerTask(GUILD, ALICE, shift, () => 0.1, NOW))!;
		const wrong = (task.answer + 1) % 3;
		expect(await answerTask(GUILD, ALICE, task.id, wrong, () => 0, NOW)).toContain(task.options[task.answer]);
		await expect(answerTask(GUILD, ALICE, task.id, task.answer, () => 0, NOW)).rejects.toThrow(/over/);
		expect((await account()).wallet).toBe(wallet);
	});

	it("is over after ten minutes, and when the next shift brings another", async () => {
		const { wallet } = await getOrCreateAccount(GUILD, ALICE);
		const old = (await offerTask(GUILD, ALICE, shift, () => 0.1, NOW))!;
		await expect(answerTask(GUILD, ALICE, old.id, old.answer, () => 0, NOW + CAREERS.taskMs)).rejects.toThrow(/over/);
		const next = (await offerTask(GUILD, ALICE, shift, () => 0.1, NOW))!;
		await expect(answerTask(GUILD, ALICE, old.id, old.answer, () => 0, NOW)).rejects.toThrow(/over/);
		await expect(answerTask(GUILD, ALICE, next.id, Number.NaN, () => 0, NOW)).rejects.toThrow(/over/);
		expect((await account()).wallet).toBe(wallet);
	});

	it("brings back bait from the harbour road", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		const task = (await offerTask(GUILD, ALICE, { ...shift, jobId: "delivery_driver" }, () => 0, NOW))!;
		expect(await answerTask(GUILD, ALICE, task.id, ROADS.indexOf("Past the harbour"), () => 0, NOW)).toContain(
			"2 bait",
		);
		expect((await account()).bait).toBe(2);
	});

	it("puts a Ranger's catches in the bag and the collection, and pays nothing for them yet", async () => {
		const { wallet } = await getOrCreateAccount(GUILD, ALICE);
		const task = (await offerTask(GUILD, ALICE, { ...shift, jobId: "ranger" }, () => 0.5, NOW))!;
		await expect(answerTask(GUILD, ALICE, task.id, 2, () => 0.5, NOW)).rejects.toThrow(/over/);
		expect(await answerTask(GUILD, ALICE, task.id, 0, () => 0.5, NOW)).toContain("All quiet at the river");
		const after = await account();
		expect(after.wallet).toBe(wallet);
		expect(after.bag?.reduce((sum, stack) => sum + stack.quantity, 0)).toBe(2);
		expect(after.deeds?.fish ?? 0).toBe(0);
	});

	it("lets one of two changes of job through, and none for the rest of the day", async () => {
		await getOrCreateAccount(GUILD, ALICE);
		const at = (now: number) => ({ at: new Date(now), notSince: new Date(now - CAREERS.changeMs) });
		const both = await Promise.all([
			takeJob(GUILD, ALICE, "Doctor", at(NOW)),
			takeJob(GUILD, ALICE, "Programmer", at(NOW + 1)),
		]);
		expect(both.filter(Boolean)).toHaveLength(1);
		expect(await takeJob(GUILD, ALICE, "Delivery Driver", at(NOW + DAY - 1))).toBe(false);
		expect(await takeJob(GUILD, ALICE, "Delivery Driver", at(NOW + DAY + 2))).toBe(true);
		await setAccount(GUILD, ALICE, { jobChangedAt: null });
		expect(await takeJob(GUILD, ALICE, "Doctor", at(NOW))).toBe(true);
	});
});
