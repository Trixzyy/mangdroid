import { EMPTY_WEEK, type QuestionType } from "@testify/shared";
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
		const week = { ...EMPTY_WEEK, tue: [{ start: "09:00", end: "12:00" }] };

		expect([nextPeriod(week, "mon"), nextPeriod(week, "tue")]).toEqual([
			{ start: "18:00", end: "21:00" },
			{ start: "13:00", end: "14:00" },
		]);
	});

	/** A day ending at 23:00 was offered 22:00–23:00 again, an overlap the form then refused. */
	it("never suggests a time that is taken, the night before and the morning after included", () => {
		const late = { ...EMPTY_WEEK, mon: [{ start: "20:00", end: "23:00" }] };
		const overnight = { ...EMPTY_WEEK, mon: [{ start: "18:00", end: "02:00" }] };
		const full = { ...EMPTY_WEEK, mon: [{ start: "00:00", end: "00:00" }] };

		expect(nextPeriod(late, "mon")).toEqual({ start: "23:00", end: "00:00" });
		expect(nextPeriod(overnight, "mon")).toEqual({ start: "17:00", end: "18:00" });
		expect(nextPeriod({ ...overnight, tue: [{ start: "03:00", end: "00:00" }] }, "tue")).toEqual({
			start: "02:00",
			end: "03:00",
		});
		expect(nextPeriod(full, "mon")).toBeNull();
	});
});
