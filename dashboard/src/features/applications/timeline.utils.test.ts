import { timelineOf } from "@/features/applications/timeline.utils";
import { applicationDetail } from "@/test/fixtures/applications";

describe("timelineOf", () => {
	/** The history holds only the votes a later one replaced, so a single change was once never shown. */
	it("puts everything in the order it happened, with a changed vote shown as it was", () => {
		const lines = timelineOf({
			...applicationDetail,
			interview: { byName: "admin", at: "2026-12-12T09:00:00.000Z", message: "" },
			decision: {
				status: "accepted",
				byName: null,
				at: "2026-12-13T09:00:00.000Z",
				message: "",
				override: false,
				explanation: "",
			},
		});

		expect(lines.map((line) => line.kind)).toEqual([
			"sent",
			"vote",
			"vote",
			"assessment",
			"note",
			"interview",
			"decision",
		]);
		expect(lines[1]).toMatchObject({ vote: "abstain", replaced: true, comment: "Not seen enough of them yet." });
		expect(lines[2]).toMatchObject({ vote: "approve", replaced: false });
		expect(new Set(lines.map((line) => line.key)).size).toBe(lines.length);
	});
});
