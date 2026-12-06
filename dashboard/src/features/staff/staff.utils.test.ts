import { limitFrom, patched, withLevels } from "@/features/staff/staff.utils";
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

	it("applies a limit and a request channel, and reads only limits the server would take", () => {
		const next = patched(staffOverview, { limits: { kick: 1 }, requestChannelId: "200000000000000009" });

		expect(next.limits).toEqual({ ...staffOverview.limits, kick: 1 });
		expect(next.requestChannelId).toBe("200000000000000009");
		expect(patched(next, { enabled: false }).requestChannelId).toBe("200000000000000009");
		expect(["0", "100", " 7 ", "", "101", "-1", "2.5", "x"].map(limitFrom)).toEqual([
			0,
			100,
			7,
			null,
			null,
			null,
			null,
			null,
		]);
	});
});
