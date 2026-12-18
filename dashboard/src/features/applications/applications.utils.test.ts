import { type QuestionType } from "@testify/shared";
import { moved, nextPeriod, readAnswerIssue, stepsOf } from "@/features/applications/applications.utils";

describe("stepsOf", () => {
	/** Five answers to a step keeps a long form short on a phone, and an information section always opens a step. */
	it("starts a step every five answers and at every information section", () => {
		const types: QuestionType[] = ["short", "short", "short", "short", "short", "long", "info", "checkbox"];
		const steps = stepsOf(types.map((type, index) => ({ type, index })));

		expect(steps.map((step) => step.map((question) => question.index))).toEqual([[0, 1, 2, 3, 4], [5], [6, 7]]);
	});
});

describe("readAnswerIssue", () => {
	it("reads the server's issue codes and ignores anything else", () => {
		expect([readAnswerIssue("too_long:300"), readAnswerIssue("required"), readAnswerIssue("<script>")]).toEqual([
			{ code: "too_long", limit: 300 },
			{ code: "required" },
			null,
		]);
	});
});

describe("moved and nextPeriod", () => {
	it("moves a question within the list and never past either end", () => {
		expect([moved(["a", "b", "c"], 0, 1), moved(["a", "b", "c"], 0, -1)]).toEqual([
			["b", "a", "c"],
			["a", "b", "c"],
		]);
	});

	it("suggests the evening for an empty day and the hour after the last period otherwise", () => {
		expect([nextPeriod([]), nextPeriod([{ start: "09:00", end: "12:00" }])]).toEqual([
			{ start: "18:00", end: "21:00" },
			{ start: "13:00", end: "14:00" },
		]);
	});
});
