import {
	colourAlpha,
	contrastRatio,
	darkerColour,
	DEFAULT_THEME,
	hexColour,
	themeContrastIssues,
	themeOf,
} from "@testify/shared";

describe("shared theme", () => {
	it("resolves built-in, host and server values field by field", () => {
		const host = { brand: "#123456", text: "#eeeeee" };
		const server = { brand: "#abcdef", backgroundFrom: null as never };
		expect(themeOf(host, server)).toMatchObject({ brand: "#abcdef", text: "#eeeeee", muted: DEFAULT_THEME.muted });
		expect(themeOf(null, null)).toEqual(DEFAULT_THEME);
	});

	it("accepts only lower-normalised RRGGBB hex", () => {
		expect(hexColour.parse("#ABCDEF")).toBe("#abcdef");
		for (const value of ["Gold", "rgb(255, 0, 0)", "#fff", "rgba(0,0,0,0.5)"]) {
			expect(hexColour.safeParse(value).success).toBe(false);
		}
	});

	it("checks readability against card backgrounds", () => {
		expect(themeContrastIssues(DEFAULT_THEME)).toEqual([]);
		expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 1);
		expect(themeContrastIssues({ ...DEFAULT_THEME, text: "#777777" }).length).toBeGreaterThan(0);
	});

	it("derives a darker brand and transparent glow", () => {
		expect(darkerColour("#ff9f1c")).toMatch(/^#[0-9a-f]{6}$/);
		expect(colourAlpha("#ff9f1c", 0.3)).toBe("rgba(255, 159, 28, 0.30)");
	});
});
