import { gapAt, landing } from "@/features/applications/useReorder";

const BOXES = [
	{ top: 0, height: 100 },
	{ top: 120, height: 60 },
	{ top: 200, height: 100 },
];

describe("reordering a list by dragging", () => {
	it("points at the gap nearest the pointer, past either end too", () => {
		expect([-50, 49, 51, 149, 151, 249, 251, 900].map((y) => gapAt(BOXES, y))).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
		expect(gapAt([], 10)).toBe(0);
	});

	it("leaves an item where it was in the gap on either side of it", () => {
		expect([0, 1, 2, 3].map((gap) => landing({ from: 1, gap }))).toEqual([0, 1, 1, 2]);
	});
});
