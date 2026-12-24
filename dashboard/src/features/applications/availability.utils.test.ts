import {
	EMPTY_WEEK,
	shiftAvailability,
	WEEKDAYS,
	weekFromSpans,
	type WeeklyAvailability,
	weekSpans,
} from "@testify/shared";
import {
	blockState,
	copiedToEveryDay,
	coverage,
	hourCells,
	hoursText,
	onlyBlocks,
	spansInZone,
	toggledBlock,
	withBlocks,
	zoneCity,
	zonesByRegion,
} from "@/features/applications/availability.utils";
import { t } from "@/test/english";

const week = (days: Partial<WeeklyAvailability>): WeeklyAvailability => ({ ...EMPTY_WEEK, ...days });

describe("tapping parts of the week", () => {
	it("writes neighbouring parts as one time, and takes one back out again", () => {
		const both = toggledBlock(toggledBlock(EMPTY_WEEK, "mon", "evening"), "mon", "late");

		expect(both).toEqual(week({ mon: [{ start: "17:00", end: "02:00" }] }));
		expect(toggledBlock(both, "mon", "late")).toEqual(week({ mon: [{ start: "17:00", end: "22:00" }] }));
	});

	it("keeps Sunday's late night on Sunday, though it ends on Monday", () => {
		const late = toggledBlock(EMPTY_WEEK, "sun", "late");

		expect(late).toEqual(week({ sun: [{ start: "22:00", end: "02:00" }] }));
		expect(blockState(late, "sun", "late")).toBe("on");
		expect(toggledBlock(late, "sun", "late")).toEqual(EMPTY_WEEK);
	});

	/** Time somebody typed is never lost to a tap: a half-held part fills up, and the rest of the day stays. */
	it("fills a part held only in part, and leaves the exact times beside it", () => {
		const typed = week({ mon: [{ start: "18:30", end: "23:15" }] });

		expect(blockState(typed, "mon", "evening")).toBe("part");
		expect(onlyBlocks(typed)).toBe(false);
		expect(toggledBlock(typed, "mon", "evening")).toEqual(week({ mon: [{ start: "17:00", end: "23:15" }] }));
	});

	it("changes nothing when a day already holds as many times as can be stored", () => {
		const full = week({
			mon: [
				{ start: "00:00", end: "01:00" },
				{ start: "02:00", end: "03:00" },
				{ start: "04:00", end: "05:00" },
				{ start: "06:00", end: "07:00" },
			],
		});

		expect(toggledBlock(full, "mon", "evening")).toBe(full);
	});

	it("copies one day over the others without two nights meeting", () => {
		const copied = copiedToEveryDay(
			week({
				fri: [
					{ start: "01:00", end: "03:00" },
					{ start: "22:00", end: "02:00" },
				],
			}),
			"fri",
		);

		expect(copied.mon).toEqual([{ start: "22:00", end: "03:00" }]);
	});
});

describe("weekFromSpans", () => {
	it("reads back every week it is given, whole days and a full week included", () => {
		const held = [
			withBlocks(EMPTY_WEEK, WEEKDAYS, ["evening", "late"]),
			week({ wed: [{ start: "00:00", end: "00:00" }] }),
			Object.fromEntries(WEEKDAYS.map((day) => [day, [{ start: "00:00", end: "00:00" }]])) as WeeklyAvailability,
		];

		for (const each of held) expect(weekFromSpans(weekSpans(each))).toEqual(each);
		expect(shiftAvailability(held[1]!, "UTC", "UTC")).toEqual([{ day: "wed", start: "00:00", end: "24:00" }]);
	});
});

describe("hoursText", () => {
	it("adds the week up and says when most of it is", () => {
		expect(hoursText(EMPTY_WEEK, t)).toBeNull();
		expect(hoursText(withBlocks(EMPTY_WEEK, ["mon", "tue"], ["evening"]), t)).toBe(
			"About 10 hours a week, mostly evenings",
		);
		expect(hoursText(withBlocks(EMPTY_WEEK, ["mon"], ["morning", "late"]), t)).toBe("About 8 hours a week");
	});
});

describe("coverage", () => {
	it("counts only the hours both share, and says nothing when none are wanted", () => {
		const free = weekSpans(week({ mon: [{ start: "18:00", end: "21:00" }] }));
		const wanted = weekSpans(week({ mon: [{ start: "20:00", end: "00:00" }] }));

		expect(coverage(free, wanted)).toEqual({ covered: 1, wanted: 4 });
		expect(coverage(free, [])).toBeNull();
	});
});

describe("the week in another zone", () => {
	it("moves the hours, round the end of the week too, and marks an hour held in part", () => {
		const cells = hourCells(
			spansInZone(week({ sun: [{ start: "22:30", end: "23:30" }] }), "UTC", "Asia/Tokyo"),
			spansInZone(week({ mon: [{ start: "08:00", end: "09:00" }] }), "Asia/Tokyo", "Asia/Tokyo"),
		);

		expect(cells).toHaveLength(168);
		expect(cells[7]).toEqual({ free: "some", wanted: false });
		expect(cells[8]).toEqual({ free: "some", wanted: true });
		expect(cells.filter(({ free }) => free !== "none")).toHaveLength(2);
	});
});

describe("time zones", () => {
	it("names a zone by its city, and always offers the one in use", () => {
		expect(zoneCity("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
		expect(zonesByRegion("Etc/GMT+1").flatMap(({ zones }) => zones)).toEqual(
			expect.arrayContaining(["Etc/GMT+1", "UTC", "Europe/London"]),
		);
	});
});
