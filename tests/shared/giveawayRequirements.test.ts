import { CATCHES } from "@lib/economy/gathering.util";
import {
	answerKey,
	COUNT_KINDS,
	type GiveawayRequirement,
	giveawayRequirements,
	isRightAnswer,
	requirementsProblem,
	requirementText,
	splitRequirements,
	withRequirement,
} from "@testify/shared";

const ROLE = "300000000000000001";
const question = (...answers: string[]) => ({ kind: "question" as const, question: "Which?", answers });

describe("a requirement", () => {
	/** The API and the forms must never disagree about what can be saved. */
	it.each<[string, GiveawayRequirement, boolean]>([
		["a level", { kind: "level", count: 10 }, true],
		["level zero", { kind: "level", count: 0 }, false],
		["something that is not a number", { kind: "level", count: Number.NaN }, false],
		["half a message", { kind: "messages", count: 1.5, days: 7 }, false],
		["more days than are counted", { kind: "messages", count: 5, days: 31 }, false],
		["five days out of three", { kind: "activeDays", count: 5, days: 3 }, false],
		["no role", { kind: "roles", roleIds: [], all: false }, false],
		["a role", { kind: "notRoles", roleIds: [ROLE] }, true],
		["a question", question("Mango"), true],
		["a question with only punctuation for an answer", question("?!"), false],
		["a question without an answer", question(), false],
	])("with %s is judged the same by the form and by the API", (_name, entry, fine) => {
		expect(requirementsProblem([entry]) === null).toBe(fine);
		expect(giveawayRequirements.safeParse([entry]).success).toBe(fine);
	});

	it("is asked for once, however often it is set", () => {
		const first = withRequirement([{ kind: "booster" }], { kind: "level", count: 5 });
		expect(withRequirement(first, { kind: "level", count: 9 })).toEqual([
			{ kind: "level", count: 9 },
			{ kind: "booster" },
		]);
		expect(giveawayRequirements.safeParse([{ kind: "booster" }, { kind: "booster" }]).success).toBe(false);
	});

	it("never asks for more kinds of catch than there are", () => {
		expect(COUNT_KINDS.catches.max).toBeLessThanOrEqual(CATCHES.length);
	});

	it("keeps the answer to a question off the post", () => {
		expect(requirementText(question("Mango"), String)).not.toMatch(/mango/i);
	});
});

describe("an answer", () => {
	it("counts however it is capitalised, spaced, accented or punctuated", () => {
		for (const typed of ["mango  smoothie", "Mango Smoothie!", "MANGÓ-SMOOTHIE"]) {
			expect(isRightAnswer(question("Mango smoothie", "papaya"), typed)).toBe(true);
		}
		expect(isRightAnswer(question("Mango smoothie"), "mango")).toBe(false);
		expect(isRightAnswer(question("Mango smoothie"), " ?! ")).toBe(false);
		expect(answerKey("マンゴー")).not.toBe("");
	});
});

it("keeps excluding requirements in force where any one of the rest is enough", () => {
	const all: GiveawayRequirement[] = [{ kind: "level", count: 5 }, { kind: "booster" }, { kind: "noWin", count: 30 }];
	expect(splitRequirements(all, true).always).toEqual([{ kind: "noWin", count: 30 }]);
	expect(splitRequirements(all.slice(1), true).any).toBe(false);
});
