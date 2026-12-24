import { GOAL } from "@config/constants";
import { claimable, goalWeek, shareOf, targetAfter, weekBefore, weekEndsAt } from "@lib/economy/goal.util";

describe("the goal's week", () => {
	it("runs from Monday to Sunday in UTC", () => {
		expect(goalWeek(Date.parse("2026-12-21T00:00:00Z"))).toBe("2026-12-21");
		expect(goalWeek(Date.parse("2026-12-27T23:59:59Z"))).toBe("2026-12-21");
		expect(goalWeek(Date.parse("2026-12-28T00:00:00Z"))).toBe("2026-12-28");
		expect(weekBefore("2027-01-04")).toBe("2026-12-28");
		expect(new Date(weekEndsAt("2026-12-28")).toISOString()).toBe("2027-01-04T00:00:00.000Z");
	});
});

describe("the goal's size", () => {
	it("asks for a tenth more than last week, in round tens, and never less than the smallest goal", () => {
		expect(targetAfter(0)).toBe(GOAL.minTarget);
		expect(targetAfter(300)).toBe(330);
		expect(targetAfter(301)).toBe(340);
	});
});

describe("a share of the goal", () => {
	const week = { week: "2026-12-21", trips: 100, target: 100, mine: GOAL.minTrips, paid: false };

	it("is there for whoever did their part of a reached goal, once", () => {
		expect(claimable(week)).toBe(true);
		expect(claimable({ ...week, paid: true })).toBe(false);
		expect(claimable({ ...week, mine: GOAL.minTrips - 1 })).toBe(false);
		expect(claimable({ ...week, trips: 99 })).toBe(false);
	});

	it("is found wherever the account keeps that week, and not taken for another", () => {
		const share = { week: "2026-12-14", trips: 12, paid: false };
		expect(shareOf({ goal: share, lastGoal: null }, "2026-12-14")).toBe(share);
		expect(shareOf({ goal: null, lastGoal: share }, "2026-12-14")).toBe(share);
		expect(shareOf({ lastGoal: share }, "2026-12-21")).toBeNull();
	});
});
