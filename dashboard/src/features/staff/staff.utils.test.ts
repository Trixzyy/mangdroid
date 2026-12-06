import { patched, withLevels } from "@/features/staff/staff.utils";
import { staffOverview } from "@/test/fixtures/moderation";

describe("staff levels in the page", () => {
	/** A role in two levels would have two answers for what its holders may do. */
	it("moves a role given another level out of the one it held", () => {
		const levels = withLevels(staffOverview.levels, { senior: ["300000000000000002"] });

		expect(levels.moderator).toEqual([]);
		expect(levels.senior).toEqual(["300000000000000002"]);
	});

	it("applies a change to an action without touching the others", () => {
		const next = patched(staffOverview, { actions: { ban: "moderator" } });

		expect(next.actions.ban).toBe("moderator");
		expect(next.actions.kick).toBe("moderator");
		expect(next.enabled).toBe(true);
	});
});
