import { readableAsText, visibleAsShape, worstContrast, writableOn } from "@lib/canvas/gradient.util";
import { contrastRatio } from "@testify/shared";

const SURFACE = "#313338";

/** Real-looking roles, and the ones that are hardest to read: near black, black to white, and red to green. */
const ROLES = [
	["#ff5fa2", "#ffb347"],
	["#a9c9ff", "#ffbbec", "#ffc3a0"],
	["#1a0033", "#7a0019"],
	["#000001", "#ffffff"],
	["#ff0000", "#00ff00"],
	["#808080"],
	["#313338"],
];

describe("a role's colours on a card", () => {
	it.each(ROLES.map((stops) => [stops.join(" to "), stops] as const))("keeps %s readable all along", (_, stops) => {
		expect(worstContrast(readableAsText(stops, SURFACE), SURFACE)).toBeGreaterThanOrEqual(4.5);
		expect(worstContrast(visibleAsShape(stops, SURFACE), SURFACE)).toBeGreaterThanOrEqual(1.6);

		const written = writableOn(stops);
		expect(worstContrast(written.stops, written.ink)).toBeGreaterThanOrEqual(4.5);
	});

	/** A host can set a light theme, where the colours have to go darker instead. */
	it("reads on a light card too", () => {
		expect(worstContrast(readableAsText(["#fff3b0", "#ffd6e8"], "#f4f4f5"), "#f4f4f5")).toBeGreaterThanOrEqual(4.5);
	});

	it("leaves a colour alone that already reads", () => {
		expect(readableAsText(["#ffb347", "#a9c9ff"], SURFACE)).toEqual(["#ffb347", "#a9c9ff"]);
	});

	/** Red to green passes through an olive darker than either end, so checking the two ends is not enough. */
	it("measures the blend between two colours and not only the colours", () => {
		const ends = Math.min(contrastRatio("#ff0000", "#000000"), contrastRatio("#00ff00", "#000000"));
		expect(worstContrast(["#ff0000", "#00ff00"], "#000000")).toBeLessThan(ends);
	});
});
